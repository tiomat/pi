import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setKeybindings, Text, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { VirtualTerminal } from "../../tui/test/virtual-terminal.ts";
import { KeybindingsManager } from "../src/core/keybindings.ts";
import type { SessionInfo } from "../src/core/session-manager.ts";
import { markSessionBusy, readBusySessions } from "../src/core/session-status.ts";
import { SessionSidebar } from "../src/modes/interactive/components/session-sidebar.ts";
import { createInteractiveTui, InteractiveMode } from "../src/modes/interactive/interactive-mode.ts";
import { initTheme } from "../src/modes/interactive/theme/theme.ts";

const UP = "\x1b[A";
const DOWN = "\x1b[B";
const ENTER = "\r";
const ESCAPE = "\x1b";

function makeSession(id: string, text: string, modified: number, name?: string): SessionInfo {
	return {
		path: `/tmp/${id}.jsonl`,
		id,
		cwd: "/tmp/project",
		name,
		created: new Date(0),
		modified: new Date(modified),
		messageCount: 1,
		firstMessage: text,
		allMessagesText: text,
	};
}

async function flushPromises(): Promise<void> {
	await new Promise<void>((resolve) => {
		setImmediate(resolve);
	});
}

type SidebarHandlers = {
	onSelect: Mock<(sessionPath: string) => void>;
	onNewSession: Mock<() => void>;
	onCancel: Mock<() => void>;
	onToggle: Mock<() => void>;
	onChange: Mock<() => void>;
};

async function createSidebar(
	sessions: SessionInfo[],
	currentFile: string | undefined,
	handlers?: SidebarHandlers,
	busy: ReadonlyMap<string, unknown> = new Map(),
): Promise<SessionSidebar & { handlers: SidebarHandlers }> {
	const resolved: SidebarHandlers = handlers ?? {
		onSelect: vi.fn<(sessionPath: string) => void>(),
		onNewSession: vi.fn<() => void>(),
		onCancel: vi.fn<() => void>(),
		onToggle: vi.fn<() => void>(),
		onChange: vi.fn<() => void>(),
	};
	const sidebar = new SessionSidebar({
		keybindings: new KeybindingsManager(),
		listSessions: async () => sessions,
		getViewportHeight: () => 20,
		currentSessionFile: () => currentFile,
		readBusySessions: () => busy,
		isFocused: () => true,
		canFocus: () => true,
		onSelect: resolved.onSelect,
		onNewSession: resolved.onNewSession,
		onCancel: resolved.onCancel,
		onToggle: resolved.onToggle,
		onChange: resolved.onChange,
	});
	await sidebar.refresh();
	return Object.assign(sidebar, { handlers: resolved });
}

/** The click handler lives on the scrolled content, which is the first child of the scroll view. */
function clickRow(sidebar: SessionSidebar, row: number): void {
	const list = sidebar.children[0] as { handleMouse?: (event: TuiMouseEvent) => unknown };
	list.handleMouse?.({
		type: "click",
		button: "left",
		x: 1,
		y: row,
		screenX: 1,
		screenY: row,
		width: 40,
		height: 20,
		shift: false,
		alt: false,
		ctrl: false,
		clickCount: 1,
	});
}

function renderedText(sidebar: SessionSidebar, width = 40): string[] {
	return [...sidebar.render(width)].map((line) => line.replace(/\x1b\[[0-9;]*m/g, ""));
}

describe("session sidebar", () => {
	beforeEach(() => {
		initTheme("dark");
		setKeybindings(new KeybindingsManager());
	});

	it("lists sessions of the directory and selects the current one", async () => {
		const sidebar = await createSidebar(
			[
				makeSession("a", "Fix the flaky test", Date.now(), "flaky test"),
				makeSession("b", "Add the sidebar", Date.now() - 60_000),
			],
			"/tmp/b.jsonl",
		);

		const lines = renderedText(sidebar);
		expect(lines[0]).toContain("Sessions");
		expect(lines[1]).toContain("+ New session");
		expect(lines[2]).toContain("flaky test");
		expect(lines[3]).toContain("Add the sidebar");

		sidebar.handleInput(ENTER);
		expect(sidebar.handlers.onSelect).toHaveBeenCalledWith("/tmp/b.jsonl");
	});

	it("moves the selection with the arrow keys and reports the change", async () => {
		const sidebar = await createSidebar(
			[makeSession("a", "first", Date.now()), makeSession("b", "second", Date.now() - 60_000)],
			"/tmp/a.jsonl",
		);
		sidebar.handlers.onChange.mockClear();

		sidebar.handleInput(DOWN);
		expect(sidebar.handlers.onChange).toHaveBeenCalledOnce();
		sidebar.handleInput(ENTER);
		expect(sidebar.handlers.onSelect).toHaveBeenCalledWith("/tmp/b.jsonl");

		sidebar.handleInput(UP);
		sidebar.handleInput(ENTER);
		expect(sidebar.handlers.onSelect).toHaveBeenLastCalledWith("/tmp/a.jsonl");
	});

	it("starts a new session from the new-session row", async () => {
		const sidebar = await createSidebar([makeSession("a", "first", Date.now())], "/tmp/a.jsonl");

		sidebar.handleInput(UP);
		sidebar.handleInput(ENTER);
		expect(sidebar.handlers.onNewSession).toHaveBeenCalledOnce();
		expect(sidebar.handlers.onSelect).not.toHaveBeenCalled();
	});

	it("starts a new session when the row is clicked", async () => {
		const sidebar = await createSidebar([makeSession("a", "first", Date.now())], "/tmp/a.jsonl");

		clickRow(sidebar, 1);
		expect(sidebar.handlers.onNewSession).toHaveBeenCalledOnce();
		expect(sidebar.handlers.onSelect).not.toHaveBeenCalled();

		clickRow(sidebar, 2);
		expect(sidebar.handlers.onSelect).toHaveBeenCalledWith("/tmp/a.jsonl");
	});

	it("hands the toggle, cancel, and new-session keys to the host", async () => {
		const sidebar = await createSidebar([makeSession("a", "first", Date.now())], "/tmp/a.jsonl");

		sidebar.handleInput("\x02");
		expect(sidebar.handlers.onToggle).toHaveBeenCalledOnce();
		sidebar.handleInput(ESCAPE);
		expect(sidebar.handlers.onCancel).toHaveBeenCalledOnce();
	});

	it("shows an inline error when the list cannot be read", async () => {
		const sidebar = new SessionSidebar({
			keybindings: new KeybindingsManager(),
			listSessions: async () => {
				throw new Error("session directory is gone");
			},
			getViewportHeight: () => 20,
			currentSessionFile: () => undefined,
			readBusySessions: () => new Map(),
			isFocused: () => true,
			canFocus: () => true,
			onSelect: vi.fn(),
			onNewSession: vi.fn(),
			onCancel: vi.fn(),
			onToggle: vi.fn(),
			onChange: vi.fn(),
		});
		await sidebar.refresh();
		await flushPromises();

		expect(renderedText(sidebar, 80).join("\n")).toContain("Could not list sessions: session directory is gone");
	});

	it("marks sessions another pi process is working on", async () => {
		const sidebar = await createSidebar(
			[makeSession("a", "first", Date.now()), makeSession("b", "second", Date.now() - 60_000)],
			"/tmp/a.jsonl",
			undefined,
			new Map([["/tmp/b.jsonl", { pid: 1 }]]),
		);
		sidebar.refreshStatus();

		const lines = renderedText(sidebar);
		expect(lines[2]).not.toContain("◐");
		expect(lines[3]).toContain("◐");
	});

	it("redraws only when the busy markers changed", async () => {
		const busy = new Map<string, unknown>([["/tmp/b.jsonl", { pid: 1 }]]);
		const sidebar = await createSidebar(
			[makeSession("a", "first", Date.now()), makeSession("b", "second", Date.now() - 60_000)],
			"/tmp/a.jsonl",
			undefined,
			busy,
		);
		sidebar.handlers.onChange.mockClear();

		sidebar.refreshStatus();
		expect(sidebar.handlers.onChange).toHaveBeenCalledOnce();

		sidebar.refreshStatus();
		expect(sidebar.handlers.onChange).toHaveBeenCalledOnce();
	});

	it("keeps every line inside the sidebar width", async () => {
		const sidebar = await createSidebar(
			[makeSession("a", "a very long session title that does not fit into the sidebar", Date.now())],
			"/tmp/a.jsonl",
		);

		for (const width of [20, 32, 60]) {
			for (const line of renderedText(sidebar, width)) {
				expect(line.length).toBeLessThanOrEqual(width);
			}
		}
	});
});

type SidebarToggleContext = {
	sessionSidebar: SessionSidebar;
	sidebarShown: boolean;
	renderer: ReturnType<typeof createInteractiveTui>;
	ui: ReturnType<typeof createInteractiveTui>;
	editor: Text;
	settingsManager: { getSidebarWidth: () => number };
	showStatus: (message: string) => void;
	refreshSessionSidebar: () => void;
};

/** InteractiveMode.prototype has getters for session, settingsManager, and sessionManager, so shadow them. */
function makePrototypeContext<T>(fields: Record<string, unknown>): T {
	const context = Object.create(InteractiveMode.prototype) as Record<string, unknown>;
	for (const [key, value] of Object.entries(fields)) {
		Object.defineProperty(context, key, { value, writable: true, configurable: true, enumerable: true });
	}
	return context as T;
}

function makeSidebarContext(fields: Record<string, unknown>): SidebarToggleContext {
	return makePrototypeContext<SidebarToggleContext>(fields);
}

const toggleSidebar = (
	InteractiveMode.prototype as unknown as {
		toggleSessionSidebar(this: SidebarToggleContext): void;
	}
).toggleSessionSidebar;

describe("session sidebar focus", () => {
	beforeEach(() => {
		initTheme("dark");
	});

	it("shows and focuses the sidebar, then hides it and returns to the editor", async () => {
		const terminal = new VirtualTerminal(120, 24);
		const ui = createInteractiveTui({
			tuiMode: "fullscreen",
			showHardwareCursor: false,
			logDirectory: "/tmp",
			terminal,
		});
		setKeybindings(new KeybindingsManager());
		const sidebar = await createSidebar([makeSession("a", "first", Date.now())], "/tmp/a.jsonl");
		const editor = new Text("editor", 0, 0);
		const context = makeSidebarContext({
			sessionSidebar: sidebar,
			sidebarShown: false,
			renderer: ui,
			ui,
			editor,
			settingsManager: { getSidebarWidth: () => 32 },
			showStatus: vi.fn(),
			sessionManager: { getSessionFile: () => "/tmp/a.jsonl" },
		});
		ui.setFocus(editor);

		toggleSidebar.call(context);
		expect(context.sidebarShown).toBe(true);
		expect(ui.getFocusedComponent()).toBe(sidebar);

		toggleSidebar.call(context);
		expect(context.sidebarShown).toBe(false);
		expect(ui.getFocusedComponent()).toBe(editor);
	});

	it("explains that the sidebar needs fullscreen mode", async () => {
		const terminal = new VirtualTerminal(120, 24);
		const ui = createInteractiveTui({
			tuiMode: "regular",
			showHardwareCursor: false,
			logDirectory: "/tmp",
			terminal,
		});
		setKeybindings(new KeybindingsManager());
		const sidebar = await createSidebar([makeSession("a", "first", Date.now())], "/tmp/a.jsonl");
		const showStatus = vi.fn<(message: string) => void>();
		const context = makeSidebarContext({
			sessionSidebar: sidebar,
			sidebarShown: false,
			renderer: ui,
			ui,
			editor: new Text("editor", 0, 0),
			settingsManager: { getSidebarWidth: () => 32 },
			showStatus,
		});

		toggleSidebar.call(context);
		expect(context.sidebarShown).toBe(false);
		expect(showStatus).toHaveBeenCalledWith("The session sidebar is available in fullscreen mode only");
	});
});

type MarkerSession = {
	sessionFile: string | undefined;
	isStreaming: boolean;
	isCompacting: boolean;
	subscribe: (listener: (event: { type: string }) => void) => () => void;
	emit: (event: { type: string }) => void;
	listenerCount: () => number;
};

function makeMarkerSession(sessionFile: string | undefined, streaming = false): MarkerSession {
	const listeners = new Set<(event: { type: string }) => void>();
	return {
		sessionFile,
		isStreaming: streaming,
		isCompacting: false,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		emit: (event) => {
			for (const listener of [...listeners]) listener(event);
		},
		listenerCount: () => listeners.size,
	};
}

type MarkerContext = {
	sessionMarkers: Map<MarkerSession, () => void>;
};

const trackSessionMarker = (
	InteractiveMode.prototype as unknown as {
		trackSessionMarker(this: MarkerContext, session: unknown): void;
	}
).trackSessionMarker;

function makeMarkerContext(): MarkerContext {
	return makePrototypeContext<MarkerContext>({ sessionMarkers: new Map() });
}

describe("session status publishing", () => {
	it("marks the session busy while it streams and clears it afterwards", () =>
		withAgentDir((agentDir) => {
			const context = makeMarkerContext();
			const session = makeMarkerSession("/tmp/project/a.jsonl", true);
			trackSessionMarker.call(context, session);
			expect([...readBusySessions(agentDir).keys()]).toEqual(["/tmp/project/a.jsonl"]);

			session.isStreaming = false;
			session.emit({ type: "agent_settled" });
			expect(readBusySessions(agentDir).size).toBe(0);

			// The cleanup of stop() also drops the listener and the marker.
			for (const cleanup of context.sessionMarkers.values()) cleanup();
			expect(session.listenerCount()).toBe(0);
			expect(readBusySessions(agentDir).size).toBe(0);
		}));

	it("keeps the marker of a session this process runs in the background", () =>
		withAgentDir((agentDir) => {
			const context = makeMarkerContext();
			const foreground = makeMarkerSession("/tmp/project/a.jsonl", false);
			const background = makeMarkerSession("/tmp/project/b.jsonl", true);
			trackSessionMarker.call(context, foreground);
			trackSessionMarker.call(context, background);

			expect([...readBusySessions(agentDir).keys()]).toEqual(["/tmp/project/b.jsonl"]);

			background.isStreaming = false;
			background.emit({ type: "agent_settled" });
			expect(readBusySessions(agentDir).size).toBe(0);
		}));

	it("reports no busy marker for a session without a file", () =>
		withAgentDir((agentDir) => {
			const context = makeMarkerContext();
			trackSessionMarker.call(context, makeMarkerSession(undefined, true));
			expect(readBusySessions(agentDir).size).toBe(0);
		}));
});

type SelectContext = {
	session: { isStreaming: boolean; isCompacting: boolean };
	sessionManager: { getSessionFile: () => string | undefined };
	runtimeHost: { isRunningInBackground: (sessionPath: string) => boolean };
	showWarning: Mock<(message: string) => void>;
	focusEditorFromSidebar: () => void;
	handleResumeSession: Mock<(sessionPath: string) => Promise<{ cancelled: boolean }>>;
};

const selectSessionFromSidebar = (
	InteractiveMode.prototype as unknown as {
		selectSessionFromSidebar(this: SelectContext, sessionPath: string): void;
	}
).selectSessionFromSidebar;

function makeSelectContext(sessionPath: string): SelectContext {
	return makePrototypeContext<SelectContext>({
		session: { isStreaming: false, isCompacting: false },
		sessionManager: { getSessionFile: () => sessionPath },
		runtimeHost: { isRunningInBackground: () => false },
		showWarning: vi.fn<(message: string) => void>(),
		focusEditorFromSidebar: () => {},
		handleResumeSession: vi.fn<(path: string) => Promise<{ cancelled: boolean }>>(async () => ({ cancelled: false })),
	});
}

/** Points the agent directory at a temporary one, so busy markers never touch ~/.pi. */
function withAgentDir<T>(run: (agentDir: string) => T): T {
	const agentDir = mkdtempSync(join(tmpdir(), "pi-sidebar-select-"));
	const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = agentDir;
	try {
		return run(agentDir);
	} finally {
		if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
		rmSync(agentDir, { recursive: true, force: true });
	}
}

describe("switching sessions from the sidebar", () => {
	it("switches to an idle session", () => {
		const context = makeSelectContext("/tmp/project/a.jsonl");
		selectSessionFromSidebar.call(context, "/tmp/b.jsonl");
		expect(context.handleResumeSession).toHaveBeenCalledWith("/tmp/b.jsonl");
		expect(context.showWarning).not.toHaveBeenCalled();
	});

	it("does nothing for the current session", () => {
		const context = makeSelectContext("/tmp/project/a.jsonl");
		selectSessionFromSidebar.call(context, "/tmp/project/a.jsonl");
		expect(context.handleResumeSession).not.toHaveBeenCalled();
	});

	it("switches away while the current response runs", () => {
		const context = makeSelectContext("/tmp/project/a.jsonl");
		context.session.isStreaming = true;
		selectSessionFromSidebar.call(context, "/tmp/b.jsonl");
		expect(context.handleResumeSession).toHaveBeenCalledWith("/tmp/b.jsonl");
		expect(context.showWarning).not.toHaveBeenCalled();
	});

	it("switches back to a session this process still runs", () => {
		const context = makeSelectContext("/tmp/project/a.jsonl");
		// Its own marker is on disk; only another process's marker may refuse the switch.
		context.runtimeHost.isRunningInBackground = (sessionPath) => sessionPath === "/tmp/b.jsonl";
		withAgentDir((agentDir) => {
			markSessionBusy("/tmp/b.jsonl", agentDir);
			selectSessionFromSidebar.call(context, "/tmp/b.jsonl");
			expect(context.handleResumeSession).toHaveBeenCalledWith("/tmp/b.jsonl");
			expect(context.showWarning).not.toHaveBeenCalled();
		});
	});

	it("refuses a session another pi process is running", () => {
		withAgentDir((agentDir) => {
			markSessionBusy("/tmp/b.jsonl", agentDir);
			const context = makeSelectContext("/tmp/project/a.jsonl");
			selectSessionFromSidebar.call(context, "/tmp/b.jsonl");
			expect(context.handleResumeSession).not.toHaveBeenCalled();
			expect(context.showWarning).toHaveBeenCalledWith("That session is running in another pi process.");
		});
	});
});
