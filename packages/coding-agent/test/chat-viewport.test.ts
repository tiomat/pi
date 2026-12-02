import { Container, HStack, Text, VStack } from "@earendil-works/pi-tui";
import { describe, expect, test, vi } from "vitest";
import { VirtualTerminal } from "../../tui/test/virtual-terminal.ts";
import { KeybindingsManager } from "../src/core/keybindings.ts";
import type { SessionInfo } from "../src/core/session-manager.ts";
import { createChatViewport } from "../src/modes/interactive/chat-viewport.ts";
import { SessionSidebar } from "../src/modes/interactive/components/session-sidebar.ts";
import { createInteractiveTui } from "../src/modes/interactive/interactive-mode.ts";
import { initTheme } from "../src/modes/interactive/theme/theme.ts";

function plainText(line: string): string {
	return line.replace(/\x1b\]8;;\x07/g, "").replace(/\x1b\[[0-9;]*m/g, "");
}

function emptyViewport(components: { document: Container | Text; sidebar?: Text }) {
	return createChatViewport({
		document: components.document,
		pendingMessages: new Container(),
		status: new Container(),
		editor: new Container(),
		footer: new Container(),
		sidebar: components.sidebar
			? { component: components.sidebar, width: 24, visible: (viewportWidth) => viewportWidth >= 100 }
			: undefined,
	});
}

function createTestSidebar(
	terminal: VirtualTerminal,
	onSelect: (sessionPath: string) => void = () => {},
): SessionSidebar {
	return new SessionSidebar({
		keybindings: new KeybindingsManager(),
		listSessions: async () => [makeSession("alpha"), makeSession("beta")],
		getViewportHeight: () => terminal.rows,
		currentSessionFile: () => "/tmp/alpha.jsonl",
		readBusySessions: () => new Map(),
		isFocused: () => false,
		canFocus: () => true,
		onSelect,
		onNewSession: () => {},
		onCancel: () => {},
		onToggle: () => {},
		onChange: () => {},
	});
}

function mountSidebar(terminal: VirtualTerminal, sidebar: SessionSidebar) {
	const ui = createInteractiveTui({
		tuiMode: "fullscreen",
		showHardwareCursor: false,
		logDirectory: "/tmp",
		terminal,
	});
	ui.setLayoutRoot(
		createChatViewport({
			document: new Text("chat line", 0, 0),
			pendingMessages: new Container(),
			status: new Container(),
			editor: new Text("editor", 0, 0),
			footer: new Container(),
			sidebar: { component: sidebar, width: 30, visible: (viewportWidth) => viewportWidth >= 100 },
		}).root,
	);
	return ui;
}

function makeSession(id: string): SessionInfo {
	return {
		path: `/tmp/${id}.jsonl`,
		id,
		cwd: "/tmp/project",
		created: new Date(0),
		modified: new Date(),
		messageCount: 1,
		firstMessage: `session ${id}`,
		allMessagesText: "",
	};
}

describe("chat viewport", () => {
	test("defaults the transcript scrollbar to auto and accepts overrides", () => {
		const automatic = createChatViewport({
			document: new Container(),
			pendingMessages: new Container(),
			status: new Container(),
			editor: new Container(),
			footer: new Container(),
		});
		const hidden = createChatViewport({
			document: new Container(),
			pendingMessages: new Container(),
			status: new Container(),
			editor: new Container(),
			footer: new Container(),
			scrollbar: "hidden",
		});

		expect(automatic.transcript.scrollbar).toBe("auto");
		expect(hidden.transcript.scrollbar).toBe("hidden");
	});

	test("puts the sidebar left of the transcript and hides it on narrow viewports", () => {
		initTheme("dark");
		const viewport = emptyViewport({ document: new Text("MAIN", 0, 0), sidebar: new Text("SIDE", 0, 0) });
		expect(viewport.root).toBeInstanceOf(HStack);

		const wide = viewport.root.render(120);
		expect(wide[0]).toContain("SIDE");
		expect(plainText(wide[0] ?? "").indexOf("MAIN")).toBe(25);

		const narrow = viewport.root.render(80);
		expect(narrow.join("\n")).not.toContain("SIDE");
		expect(narrow.join("\n")).toContain("MAIN");
	});

	test("keeps the plain layout without a sidebar", () => {
		const viewport = emptyViewport({ document: new Text("MAIN", 0, 0) });
		expect(viewport.root).toBeInstanceOf(VStack);
		expect(viewport.root.render(120).join("\n")).toContain("MAIN");
	});

	test("renders a session sidebar column in a fullscreen layout root", async () => {
		initTheme("dark");
		const terminal = new VirtualTerminal(120, 16);
		const sidebar = createTestSidebar(terminal);
		await sidebar.refresh();
		const ui = mountSidebar(terminal, sidebar);

		ui.start();
		try {
			await terminal.waitForRender();
			const lines = terminal.getViewport();
			expect(lines.some((line) => line.includes("Sessions"))).toBe(true);
			expect(lines.some((line) => line.includes("session alpha"))).toBe(true);
			expect(lines.some((line) => line.includes("chat line"))).toBe(true);
			// The column edge runs down the full height, not just next to the listed sessions.
			const bottomColumn = [...lines[15]!][29];
			expect(bottomColumn).toBe("│");
		} finally {
			ui.stop();
		}
	});

	test("switches sessions when a sidebar row is clicked", async () => {
		initTheme("dark");
		const terminal = new VirtualTerminal(120, 16);
		const onSelect = vi.fn<(sessionPath: string) => void>();
		const sidebar = createTestSidebar(terminal, onSelect);
		await sidebar.refresh();
		const ui = mountSidebar(terminal, sidebar);

		ui.start();
		try {
			await terminal.waitForRender();
			// Viewport row 0 is the header, row 1 the new-session row, so row 3 is the second session.
			terminal.sendInput("\x1b[<0;3;4M");
			terminal.sendInput("\x1b[<0;3;4m");
			await terminal.waitForRender();
			expect(onSelect).toHaveBeenCalledWith("/tmp/beta.jsonl");
		} finally {
			ui.stop();
		}
	});
});
