/**
 * Composition of the model context for /context: system prompt sections,
 * tool declarations and conversation messages, in estimated tokens.
 */

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { SystemMessage } from "@earendil-works/pi-ai";
import { estimateTokens } from "./compaction/compaction.ts";

export interface ContextSource {
	name: string;
	tokens: number;
}

export interface ContextBreakdown {
	/** Rendered system prompt and its sections. */
	system: { total: number; sections: ContextSource[] };
	/** Tool declarations replayed from the session's system messages. */
	tools: ContextSource[];
	/** Model-visible conversation messages by role. */
	messages: ContextSource[];
	/** Tool results by tool name. */
	toolResults: ContextSource[];
	/** Largest individual messages, biggest first. */
	largest: ContextSource[];
	conversationTotal: number;
}

const LARGEST_COUNT = 5;

/** Soft limits for always-on context: warn in /context, never truncate. */
export interface ContextSizeLimits {
	maxContextFileLines: number;
	maxContextFileBytes: number;
	maxSkillsShare: number;
}

const DEFAULT_SIZE_LIMITS: ContextSizeLimits = {
	maxContextFileLines: 200,
	maxContextFileBytes: 16 * 1024,
	maxSkillsShare: 0.02,
};

export interface ContextWarning {
	/** File path or prompt section the warning is about. */
	source: string;
	message: string;
}

/**
 * Warn about always-on sources that grew past their soft limits: one context file over
 * 200 lines or 16 KB, or the skills catalog over 2% of the context window. Nothing is
 * truncated; the point is to make the cost visible in /context.
 */
export function contextSizeWarnings(input: {
	breakdown: ContextBreakdown;
	contextFiles: ReadonlyArray<{ path: string; content: string }>;
	contextWindow: number;
	limits?: Partial<ContextSizeLimits>;
}): ContextWarning[] {
	const limits = { ...DEFAULT_SIZE_LIMITS, ...input.limits };
	const warnings: ContextWarning[] = [];
	for (const file of input.contextFiles) {
		const lines = file.content.split("\n").length;
		const bytes = new TextEncoder().encode(file.content).length;
		if (lines > limits.maxContextFileLines || bytes > limits.maxContextFileBytes) {
			warnings.push({
				source: file.path,
				message: `${lines.toLocaleString()} lines, ${(bytes / 1024).toFixed(1)} KB; soft limit ${limits.maxContextFileLines} lines / ${(limits.maxContextFileBytes / 1024).toFixed(0)} KB`,
			});
		}
	}
	const skills = input.breakdown.system.sections.find((section) => section.name === "skills")?.tokens ?? 0;
	if (input.contextWindow > 0 && skills > input.contextWindow * limits.maxSkillsShare) {
		warnings.push({
			source: "skills",
			message: `${skills.toLocaleString()} tokens, ${((skills / input.contextWindow) * 100).toFixed(1)}% of the window; soft limit ${(limits.maxSkillsShare * 100).toFixed(0)}%`,
		});
	}
	return warnings;
}

/** Same chars/4 heuristic the compaction code uses for prompt sections. */
function textTokens(text: string): number {
	return Math.ceil(text.length / 4);
}

/**
 * Replay the system messages of a branch: the leading one declares every
 * section and tool, later ones patch sections by name and add/remove tools.
 */
function replaySystem(messages: AgentMessage[]): {
	preamble: string;
	sections: Map<string, string>;
	tools: Map<string, number>;
} {
	const preamble: string[] = [];
	const sections = new Map<string, string>();
	const tools = new Map<string, number>();
	for (const message of messages) {
		if (message.role !== "system") continue;
		const system = message as SystemMessage;
		const content =
			typeof system.content === "string" ? system.content : system.content.map((block) => block.text).join("");
		if (content.trim()) preamble.push(content);
		for (const [name, text] of Object.entries(system.sections ?? {})) {
			if (text === null) sections.delete(name);
			else sections.set(name, text);
		}
		for (const tool of system.toolsAdded ?? []) tools.set(tool.name, textTokens(JSON.stringify(tool)));
		for (const tool of system.toolsRemoved ?? []) tools.delete(tool.name);
	}
	return { preamble: preamble.join("\n"), sections, tools };
}

/** Group estimated message tokens by key, keeping insertion order. */
function addTo(groups: Map<string, number>, key: string, tokens: number): void {
	groups.set(key, (groups.get(key) ?? 0) + tokens);
}

function toSources(groups: Map<string, number>): ContextSource[] {
	return [...groups].map(([name, tokens]) => ({ name, tokens }));
}

export function summarizeContext(input: { messages: AgentMessage[]; systemPrompt: string }): ContextBreakdown {
	const { messages, systemPrompt } = input;
	const systemState = replaySystem(messages);
	const sections: ContextSource[] = [];
	if (systemState.preamble.trim()) sections.push({ name: "preamble", tokens: textTokens(systemState.preamble) });
	for (const [name, text] of systemState.sections) sections.push({ name, tokens: textTokens(text) });
	sections.sort((a, b) => b.tokens - a.tokens);

	const byRole = new Map<string, number>();
	const byTool = new Map<string, number>();
	const largest: ContextSource[] = [];
	let conversationTotal = 0;
	for (const message of messages) {
		if (message.role === "system") continue;
		const tokens = estimateTokens(message);
		conversationTotal += tokens;
		addTo(byRole, message.role, tokens);
		if (message.role === "toolResult") addTo(byTool, message.toolName, tokens);
		largest.push({ name: message.role === "toolResult" ? `toolResult ${message.toolName}` : message.role, tokens });
	}
	largest.sort((a, b) => b.tokens - a.tokens);

	return {
		system: { total: textTokens(systemPrompt), sections },
		tools: toSources(systemState.tools).sort((a, b) => b.tokens - a.tokens),
		messages: toSources(byRole),
		toolResults: toSources(byTool).sort((a, b) => b.tokens - a.tokens),
		largest: largest.slice(0, LARGEST_COUNT),
		conversationTotal,
	};
}
