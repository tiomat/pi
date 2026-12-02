/**
 * Session list shown beside the transcript in fullscreen mode, so sessions of the current
 * directory can be switched without opening the `/resume` picker.
 */
import {
	type Component,
	type KeybindingsManager,
	ScrollView,
	type TuiMouseEvent,
	type TuiMouseEventResult,
	truncateToWidth,
	visibleWidth,
} from "@earendil-works/pi-tui";
import type { SessionInfo } from "../../../core/session-manager.ts";
import { theme } from "../theme/theme.ts";
import { formatSessionAge } from "./session-age.ts";

export interface SessionSidebarOptions {
	readonly keybindings: KeybindingsManager;
	readonly listSessions: () => Promise<SessionInfo[]>;
	/** Height of the column, from the terminal rather than from the previous layout pass. */
	readonly getViewportHeight: () => number;
	readonly currentSessionFile: () => string | undefined;
	/** Sessions other pi processes are working on, keyed by session file. */
	readonly readBusySessions: () => ReadonlyMap<string, unknown>;
	readonly isFocused: () => boolean;
	/** False while the terminal is too narrow for the column, so it cannot keep focus. */
	readonly canFocus: () => boolean;
	readonly onSelect: (sessionPath: string) => void;
	readonly onNewSession: () => void;
	readonly onCancel: () => void;
	readonly onToggle: () => void;
	readonly onChange: () => void;
}

function padToWidth(line: string, width: number): string {
	const visible = visibleWidth(line);
	return visible >= width ? truncateToWidth(line, width) : `${line}${" ".repeat(width - visible)}`;
}

function sameSessionKeys(left: ReadonlyMap<string, unknown>, right: ReadonlyMap<string, unknown>): boolean {
	if (left.size !== right.size) return false;
	for (const key of right.keys()) {
		if (!left.has(key)) return false;
	}
	return true;
}

function sessionLabel(session: SessionInfo): string {
	const text = (session.name ?? session.firstMessage).replace(/[\x00-\x1f\x7f]/g, " ").trim();
	return text.length > 0 ? text : "Untitled session";
}

/** Focusable session list. Owns the scrolling, the selection, and the keyboard handling. */
export class SessionSidebar extends ScrollView {
	/** Page keys move the selection instead of scrolling the transcript. */
	readonly capturesViewportInput = true;
	private readonly sidebarOptions: SessionSidebarOptions;
	private readonly list: SessionSidebarList;

	constructor(options: SessionSidebarOptions) {
		const list = new SessionSidebarList(options);
		super(list, {
			follow: "none",
			overscroll: "contain",
			scrollbar: "auto",
			scrollbarTrackStyle: (text) => theme.fg("borderMuted", text),
			scrollbarThumbStyle: (text) => theme.fg("muted", text),
		});
		this.sidebarOptions = options;
		this.list = list;
	}

	/** Reloads the list. The previous list stays visible until the new one arrives. */
	async refresh(): Promise<void> {
		await this.list.load();
	}

	/** Picks up busy markers of other pi processes without redrawing when nothing changed. */
	refreshStatus(): void {
		this.list.refreshStatus();
	}

	handleInput(data: string): void {
		if (!this.sidebarOptions.canFocus()) {
			this.sidebarOptions.onCancel();
			return;
		}
		const keybindings = this.sidebarOptions.keybindings;
		if (keybindings.matches(data, "app.sidebar.toggle")) {
			this.sidebarOptions.onToggle();
			return;
		}
		if (keybindings.matches(data, "app.interrupt") || keybindings.matches(data, "tui.select.cancel")) {
			this.sidebarOptions.onCancel();
			return;
		}
		if (keybindings.matches(data, "app.session.new")) {
			this.sidebarOptions.onNewSession();
			return;
		}
		if (keybindings.matches(data, "tui.select.confirm")) {
			if (this.list.getSelectedEntry() === NEW_SESSION_ENTRY) {
				this.sidebarOptions.onNewSession();
				return;
			}
			const session = this.list.getSelectedSession();
			if (session) this.sidebarOptions.onSelect(session.path);
			return;
		}

		const page = Math.max(1, this.viewportHeight - 2);
		let delta = 0;
		if (keybindings.matches(data, "tui.select.up")) delta = -1;
		else if (keybindings.matches(data, "tui.select.down")) delta = 1;
		else if (keybindings.matches(data, "tui.select.pageUp")) delta = -page;
		else if (keybindings.matches(data, "tui.select.pageDown")) delta = page;
		if (delta === 0) return;
		if (!this.list.moveSelection(delta)) return;

		this.revealSelection();
		this.sidebarOptions.onChange();
	}

	private revealSelection(): void {
		const row = this.list.selectedRow();
		const height = this.viewportHeight;
		if (height <= 0) return;
		const top = this.scrollTop;
		if (row < top) this.scrollTo(row);
		else if (row >= top + height) this.scrollTo(row - height + 1);
	}
}

/** The entry index of the "+ New session" row, which sits above the sessions. */
const NEW_SESSION_ENTRY = 0;

/** The scrolled content: a header, the new-session row, one row per session, and the right edge. */
class SessionSidebarList implements Component {
	private readonly options: SessionSidebarOptions;
	private sessions: readonly SessionInfo[] = [];
	private busySessions: ReadonlyMap<string, unknown> = new Map();
	/** Selection over `[new session, ...sessions]`; `0` is the new-session row. */
	private selectedEntry = 1;
	private loading = true;
	private loadError: string | undefined;
	private loadToken = 0;
	private cachedWidth: number | undefined;
	private cachedFocused = false;
	private cachedLines: readonly string[] | undefined;

	constructor(options: SessionSidebarOptions) {
		this.options = options;
	}

	async load(): Promise<void> {
		const token = ++this.loadToken;
		this.loading = true;
		this.onChanged();
		try {
			const sessions = await this.options.listSessions();
			if (token !== this.loadToken) return;
			this.loadError = undefined;
			this.setSessions(sessions);
		} catch (error) {
			if (token !== this.loadToken) return;
			this.loading = false;
			this.loadError = error instanceof Error ? error.message : String(error);
			this.onChanged();
		}
	}

	getSelectedEntry(): number {
		return this.selectedEntry;
	}

	getSelectedSession(): SessionInfo | undefined {
		return this.sessions[this.selectedEntry - 1];
	}

	/** Entry drawn on the content row: `0` is the new-session row, `undefined` for header and padding. */
	entryIndexAtRow(row: number): number | undefined {
		const entry = row - 1;
		return entry >= 0 && entry <= this.sessions.length ? entry : undefined;
	}

	/** Selects an entry; returns whether the selection moved. */
	select(entry: number): boolean {
		const next = Math.max(NEW_SESSION_ENTRY, Math.min(entry, this.sessions.length));
		if (next === this.selectedEntry) return false;
		this.selectedEntry = next;
		this.invalidate();
		return true;
	}

	refreshStatus(): void {
		const busySessions = this.options.readBusySessions();
		if (sameSessionKeys(busySessions, this.busySessions)) return;
		this.busySessions = busySessions;
		this.onChanged();
	}

	/** Line index of the selection inside the rendered content, below the header. */
	selectedRow(): number {
		return 1 + this.selectedEntry;
	}

	moveSelection(delta: number): boolean {
		return this.select(this.selectedEntry + delta);
	}

	invalidate(): void {
		this.cachedWidth = undefined;
		this.cachedLines = undefined;
	}

	/** Clicks are dispatched with content coordinates, so a row is the click's `y`. */
	handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
		if (event.button !== "left") return undefined;
		// Handling the press captures the gesture, so the renderer also reports the click.
		if (event.type === "press") return { handled: true, render: false };
		if (event.type !== "click") return undefined;
		const entry = this.entryIndexAtRow(event.y);
		if (entry === undefined) return { handled: true };
		if (this.select(entry)) this.options.onChange();
		if (entry === NEW_SESSION_ENTRY) {
			this.options.onNewSession();
			return { handled: true };
		}
		const session = this.getSelectedSession();
		if (session) this.options.onSelect(session.path);
		return { handled: true };
	}

	render(width: number): readonly string[] {
		const focused = this.options.isFocused();
		if (this.cachedLines && this.cachedWidth === width && this.cachedFocused === focused) {
			return this.cachedLines;
		}

		const separator = width > 1 ? theme.fg("borderMuted", "│") : "";
		const contentWidth = Math.max(1, width - (separator ? 1 : 0));
		const lines = [this.renderHeader(contentWidth), this.renderNewSession(contentWidth, focused)];

		if (this.loadError !== undefined) {
			lines.push(this.renderMessage(contentWidth, `Could not list sessions: ${this.loadError}`, "error"));
		} else if (this.sessions.length === 0) {
			lines.push(this.renderMessage(contentWidth, this.loading ? "Loading sessions…" : "No sessions yet", "dim"));
		}
		for (let index = 0; index < this.sessions.length; index++) {
			lines.push(this.renderSession(this.sessions[index]!, index, contentWidth, focused));
		}

		// The column keeps its edge below the list.
		const height = Math.max(lines.length, this.options.getViewportHeight());
		while (lines.length < height) lines.push(" ".repeat(contentWidth));

		this.cachedWidth = width;
		this.cachedFocused = focused;
		this.cachedLines = lines.map((line) => `${line}${separator}`);
		return this.cachedLines;
	}

	private setSessions(sessions: readonly SessionInfo[]): void {
		this.sessions = [...sessions];
		this.loading = false;
		const current = this.options.currentSessionFile();
		const currentIndex = current === undefined ? -1 : this.sessions.findIndex((session) => session.path === current);
		const entry = currentIndex !== -1 ? currentIndex + 1 : this.selectedEntry;
		this.selectedEntry = Math.max(NEW_SESSION_ENTRY, Math.min(entry, this.sessions.length));
		this.onChanged();
	}

	private onChanged(): void {
		this.invalidate();
		this.options.onChange();
	}

	private renderHeader(width: number): string {
		const count = this.sessions.length === 0 ? "" : String(this.sessions.length);
		const left = theme.bold(theme.fg("muted", " Sessions"));
		const padding = " ".repeat(Math.max(1, width - visibleWidth(left) - count.length - 1));
		return padToWidth(`${left}${padding}${theme.fg("dim", count)} `, width);
	}

	private renderMessage(width: number, text: string, color: "dim" | "error"): string {
		return padToWidth(theme.fg(color, truncateToWidth(` ${text}`, width, "…")), width);
	}

	private renderNewSession(width: number, focused: boolean): string {
		const selected = this.selectedEntry === NEW_SESSION_ENTRY;
		const marker = !selected ? " " : focused ? theme.fg("accent", "›") : theme.fg("muted", "•");
		const label = truncateToWidth("+ New session", Math.max(4, width - 2), "…");
		const styledLabel = selected ? theme.fg("text", label) : theme.fg("muted", label);
		const padding = " ".repeat(Math.max(1, width - 2 - visibleWidth(label)));
		const line = `${marker} ${styledLabel}${padding}`;
		return padToWidth(selected ? theme.bg("selectedBg", line) : line, width);
	}

	private renderSession(session: SessionInfo, index: number, width: number, focused: boolean): string {
		const selected = index + 1 === this.selectedEntry;
		const current = session.path === this.options.currentSessionFile();
		const marker = !selected
			? current
				? theme.fg("accent", "●")
				: " "
			: focused
				? theme.fg("accent", "›")
				: theme.fg("muted", "•");

		// A session another pi process is working on keeps its age but gets a busy dot next to it.
		const age = formatSessionAge(session.modified);
		const busy = !current && this.busySessions.has(session.path);
		const right = busy ? `◐ ${age}` : age;
		const rightWidth = visibleWidth(right);
		const nameWidth = Math.max(4, width - 2 - rightWidth - 1);
		const name = truncateToWidth(sessionLabel(session), nameWidth, "…");
		const styledName = current ? theme.bold(theme.fg("accent", name)) : theme.fg("text", name);
		const styledRight = busy ? `${theme.fg("warning", "◐")} ${theme.fg("dim", age)}` : theme.fg("dim", age);
		const padding = " ".repeat(Math.max(1, width - 2 - visibleWidth(name) - rightWidth - 1));
		const line = `${marker} ${styledName}${padding}${styledRight} `;
		return padToWidth(selected ? theme.bg("selectedBg", line) : line, width);
	}
}
