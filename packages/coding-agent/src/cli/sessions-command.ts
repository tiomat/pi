/**
 * `pi sessions`: list stored sessions or summarize one session file.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import {
	type FileEntry,
	migrateSessionEntries,
	parseSessionEntries,
	type SessionEntry,
	type SessionHeader,
	type SessionInfo,
	SessionManager,
} from "../core/session-manager.ts";
import {
	addUsageToTotals,
	computeCacheHitRate,
	createUsageTotals,
	getUsageCostBreakdown,
} from "../core/usage-totals.ts";

export interface SessionsCommandOptions {
	cwd: string;
}

interface SessionsCommandArgs {
	command: "list" | "stats" | "help";
	all: boolean;
	json: boolean;
	limit: number | undefined;
	sessionDir: string | undefined;
	ref: string | undefined;
}

export interface ToolCallStat {
	name: string;
	calls: number;
}

export interface SessionFileStats {
	messages: number;
	userMessages: number;
	assistantMessages: number;
	toolResults: number;
	toolCalls: ToolCallStat[];
	tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
	cacheHitRate: number;
	cost: number;
	compactions: number;
	branchSummaries: number;
	contextEdits: number;
	thinkingChanges: number;
	modelChanges: string[];
	models: Array<{ model: string; tokens: number; cost: number; cacheHitRate: number }>;
	startedAt: string | null;
	endedAt: string | null;
}

const HELP = `Usage:
  pi sessions list [--all] [--json] [--limit N] [--session-dir DIR]
  pi sessions stats [session] [--json] [--session-dir DIR]

  list    Sessions for the current directory (--all: every project), newest first.
  stats   Token, cost and tool statistics of one session file.
          session: file path, session ID or unique ID prefix (default: latest here).`;

/** Totals over every entry of a session file, including abandoned branches. */
export function summarizeSessionEntries(entries: FileEntry[]): SessionFileStats {
	const totals = createUsageTotals();
	const toolCalls = new Map<string, number>();
	const modelChanges: string[] = [];
	let messages = 0;
	let userMessages = 0;
	let assistantMessages = 0;
	let toolResults = 0;
	let compactions = 0;
	let branchSummaries = 0;
	let contextEdits = 0;
	let thinkingChanges = 0;
	let first: number | null = null;
	let last: number | null = null;
	const touch = (timestamp: string): void => {
		const time = Date.parse(timestamp);
		if (Number.isNaN(time)) return;
		if (first === null || time < first) first = time;
		if (last === null || time > last) last = time;
	};
	const sessionEntries: SessionEntry[] = [];

	for (const entry of entries) {
		if (entry.type === "session") {
			touch(entry.timestamp);
			continue;
		}
		sessionEntries.push(entry);
		touch(entry.timestamp);
		if (entry.type === "message") {
			messages++;
			const message = entry.message;
			if (message.role === "user") {
				userMessages++;
			} else if (message.role === "assistant") {
				assistantMessages++;
				addUsageToTotals(totals, message.usage);
				for (const block of message.content) {
					if (block.type === "toolCall") toolCalls.set(block.name, (toolCalls.get(block.name) ?? 0) + 1);
				}
			} else if (message.role === "toolResult") {
				toolResults++;
				if (message.usage) addUsageToTotals(totals, message.usage);
			}
		} else if (entry.type === "usage") {
			addUsageToTotals(totals, entry.usage);
		} else if (entry.type === "compaction" || entry.type === "branch_summary") {
			if (entry.type === "compaction") compactions++;
			else branchSummaries++;
			if (entry.usage) addUsageToTotals(totals, entry.usage);
		} else if (entry.type === "context_edit") {
			contextEdits++;
		} else if (entry.type === "thinking_level_change") {
			thinkingChanges++;
		} else if (entry.type === "model_change") {
			modelChanges.push(`${entry.provider}/${entry.modelId}`);
		}
	}

	return {
		messages,
		userMessages,
		assistantMessages,
		toolResults,
		toolCalls: [...toolCalls]
			.map(([name, calls]) => ({ name, calls }))
			.sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name)),
		tokens: {
			input: totals.input,
			output: totals.output,
			cacheRead: totals.cacheRead,
			cacheWrite: totals.cacheWrite,
			total: totals.input + totals.output + totals.cacheRead + totals.cacheWrite,
		},
		cacheHitRate: computeCacheHitRate(totals),
		cost: totals.cost,
		compactions,
		branchSummaries,
		contextEdits,
		thinkingChanges,
		modelChanges,
		models: getUsageCostBreakdown(sessionEntries).map((entry) => ({
			model: entry.key,
			tokens: entry.tokens,
			cost: entry.cost,
			cacheHitRate: entry.cacheHitRate,
		})),
		startedAt: first === null ? null : new Date(first).toISOString(),
		endedAt: last === null ? null : new Date(last).toISOString(),
	};
}

function parseCommandArgs(args: string[]): SessionsCommandArgs {
	const parsed: SessionsCommandArgs = {
		command: "list",
		all: false,
		json: false,
		limit: undefined,
		sessionDir: undefined,
		ref: undefined,
	};
	const command = args[0];
	if (command === "list" || command === "stats") parsed.command = command;
	else if (command === "help" || command === "--help" || command === "-h") parsed.command = "help";
	else if (command?.startsWith("-")) {
		/* flags only: keep list */
	} else if (command) {
		throw new Error(`unknown sessions command: ${command}`);
	}

	for (let i = parsed.command === "list" || parsed.command === "stats" ? 1 : 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === "--all" || arg === "-a") parsed.all = true;
		else if (arg === "--json") parsed.json = true;
		else if (arg === "--limit" && i + 1 < args.length) {
			const limit = Number(args[++i]);
			if (!Number.isInteger(limit) || limit <= 0) throw new Error("--limit requires a positive integer");
			parsed.limit = limit;
		} else if (arg === "--session-dir" && i + 1 < args.length) parsed.sessionDir = args[++i];
		else if (arg === "--help" || arg === "-h") parsed.command = "help";
		else if (arg.startsWith("-")) throw new Error(`unknown option: ${arg}`);
		else if (parsed.ref === undefined) parsed.ref = arg;
		else throw new Error(`unexpected argument: ${arg}`);
	}
	return parsed;
}

async function listForCwd(cwd: string, sessionDir: string | undefined): Promise<SessionInfo[]> {
	return sessionDir ? SessionManager.list(cwd, sessionDir) : SessionManager.list(cwd);
}

async function listAllSessions(sessionDir: string | undefined): Promise<SessionInfo[]> {
	return sessionDir ? SessionManager.listAll(sessionDir) : SessionManager.listAll();
}

/** Resolve a file path, exact ID or unique ID prefix; without a reference, the latest session here. */
async function resolveSession(
	ref: string | undefined,
	cwd: string,
	sessionDir: string | undefined,
): Promise<{ path: string; info?: SessionInfo } | null> {
	if (ref && fs.existsSync(ref)) return { path: path.resolve(ref) };
	if (ref) {
		const matches = (await listAllSessions(sessionDir)).filter(
			(session) => session.id === ref || session.id.startsWith(ref),
		);
		if (matches.length === 0) return null;
		if (matches.length > 1) {
			throw new Error(`session id "${ref}" matches ${matches.length} sessions; use more characters`);
		}
		const match = matches[0];
		return match ? { path: match.path, info: match } : null;
	}
	const latest = (await listForCwd(cwd, sessionDir))[0];
	return latest ? { path: latest.path, info: latest } : null;
}

function formatTokens(value: number): string {
	return value.toLocaleString("en-US");
}

function oneLine(text: string, max: number): string {
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function formatSessionList(sessions: SessionInfo[], json: boolean): string {
	if (json) {
		return JSON.stringify(
			sessions.map((session) => ({
				id: session.id,
				path: session.path,
				cwd: session.cwd,
				name: session.name ?? null,
				created: session.created.toISOString(),
				modified: session.modified.toISOString(),
				messageCount: session.messageCount,
				firstMessage: session.firstMessage,
			})),
			null,
			2,
		);
	}
	if (sessions.length === 0) return "No sessions.";
	const rows = sessions.map((session) => ({
		modified: session.modified.toISOString().slice(0, 16).replace("T", " "),
		messages: String(session.messageCount),
		label: oneLine(session.name ?? session.firstMessage, 60) || "(empty)",
		id: session.id,
	}));
	const header = { modified: "MODIFIED", messages: "MSGS", label: "NAME / FIRST MESSAGE", id: "ID" };
	const modifiedWidth = Math.max(header.modified.length, ...rows.map((row) => row.modified.length));
	const messagesWidth = Math.max(header.messages.length, ...rows.map((row) => row.messages.length));
	const labelWidth = Math.max(header.label.length, ...rows.map((row) => row.label.length));
	const render = (row: typeof header): string =>
		`${row.modified.padEnd(modifiedWidth)}  ${row.messages.padStart(messagesWidth)}  ${row.label.padEnd(labelWidth)}  ${row.id}`;
	return [render(header), ...rows.map(render)].join("\n");
}

function formatSessionStats(
	file: string,
	info: SessionInfo | undefined,
	header: SessionHeader | undefined,
	stats: SessionFileStats,
	json: boolean,
): string {
	if (json) {
		return JSON.stringify(
			{
				session: {
					id: header?.id ?? info?.id ?? null,
					path: file,
					cwd: header?.cwd ?? info?.cwd ?? null,
					name: info?.name ?? null,
				},
				stats,
			},
			null,
			2,
		);
	}
	const lines: string[] = [];
	const row = (label: string, value: string): void => {
		lines.push(`${label.padEnd(12)} ${value}`);
	};
	row("Session", info?.name ?? header?.id ?? "unknown");
	row("ID", header?.id ?? info?.id ?? "unknown");
	row("File", file);
	row("Cwd", header?.cwd ?? info?.cwd ?? "-");
	row("Started", stats.startedAt ?? "-");
	row("Ended", stats.endedAt ?? "-");
	row(
		"Messages",
		`${stats.messages} (user ${stats.userMessages}, assistant ${stats.assistantMessages}, tool results ${stats.toolResults})`,
	);
	row(
		"Tool calls",
		stats.toolCalls.length > 0 ? stats.toolCalls.map((tool) => `${tool.name} ${tool.calls}`).join(", ") : "none",
	);
	row(
		"Tokens",
		`input ${formatTokens(stats.tokens.input)}, output ${formatTokens(stats.tokens.output)}, cache read ${formatTokens(stats.tokens.cacheRead)}, cache write ${formatTokens(stats.tokens.cacheWrite)}, total ${formatTokens(stats.tokens.total)}`,
	);
	row("Cache hit", `${(stats.cacheHitRate * 100).toFixed(1)}%`);
	row("Cost", `$${stats.cost.toFixed(4)}`);
	row(
		"Compactions",
		`${stats.compactions} (branch summaries ${stats.branchSummaries}, context edits ${stats.contextEdits})`,
	);
	row(
		"Models",
		stats.models.length > 0
			? stats.models
					.map(
						(model) =>
							`${model.model} (${formatTokens(model.tokens)} tokens, $${model.cost.toFixed(4)}, ${(model.cacheHitRate * 100).toFixed(0)}% cached)`,
					)
					.join(", ")
			: "none",
	);
	if (stats.modelChanges.length > 0) row("Model changes", stats.modelChanges.join(", "));
	return lines.join("\n");
}

export async function runSessionsCommand(args: string[], options: SessionsCommandOptions): Promise<number> {
	let parsed: SessionsCommandArgs;
	try {
		parsed = parseCommandArgs(args);
	} catch (error: unknown) {
		console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
		console.error(HELP);
		return 1;
	}
	if (parsed.command === "help") {
		console.log(HELP);
		return 0;
	}
	if (parsed.command === "list") {
		const sessions = parsed.all
			? await listAllSessions(parsed.sessionDir)
			: await listForCwd(options.cwd, parsed.sessionDir);
		const limited = parsed.limit === undefined ? sessions : sessions.slice(0, parsed.limit);
		console.log(formatSessionList(limited, parsed.json));
		return 0;
	}

	let resolved: { path: string; info?: SessionInfo } | null;
	try {
		resolved = await resolveSession(parsed.ref, options.cwd, parsed.sessionDir);
	} catch (error: unknown) {
		console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
		return 1;
	}
	if (!resolved) {
		console.error(parsed.ref ? `Error: session not found: ${parsed.ref}` : "Error: no sessions for this directory");
		return 1;
	}

	const entries = parseSessionEntries(fs.readFileSync(resolved.path, "utf8"));
	migrateSessionEntries(entries);
	const header = entries.find((entry): entry is SessionHeader => entry.type === "session");
	const stats = summarizeSessionEntries(entries);
	console.log(formatSessionStats(resolved.path, resolved.info, header, stats, parsed.json));
	return 0;
}
