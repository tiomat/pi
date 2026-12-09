/**
 * Selection and previews for /drop: recent model-visible messages that can be persistently
 * omitted from future model context.
 */

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { contentText } from "@earendil-works/pi-ai";
import { estimateTokens } from "./compaction/index.ts";

/** How many recent model-visible messages /drop lists. */
export const DROP_WINDOW_SIZE = 20;

const PREVIEW_LENGTH = 80;

export interface DropCandidate {
	message: AgentMessage;
	/** 1-based position in the window; `/drop <index>` selects it. */
	index: number;
	/** Role label, with the tool name for tool results. */
	role: string;
	/** Estimated tokens the message contributes to model context. */
	tokens: number;
	/** Single-line preview of the message content. */
	preview: string;
}

function oneLine(text: string): string {
	const line = text.replace(/\s+/g, " ").trim();
	if (line.length === 0) return "(empty)";
	return line.length > PREVIEW_LENGTH ? `${line.slice(0, PREVIEW_LENGTH - 1)}…` : line;
}

function previewText(message: AgentMessage): string {
	switch (message.role) {
		case "system":
		case "user":
		case "custom":
		case "toolResult":
			return contentText(message.content, " ");
		case "assistant": {
			const text = contentText(message.content, " ");
			if (text.length > 0) return text;
			const toolCall = message.content.find((block) => block.type === "toolCall");
			return toolCall ? `[tool call: ${toolCall.name}]` : "[assistant message]";
		}
		case "bashExecution":
			return `$ ${message.command}`;
		case "branchSummary":
		case "compactionSummary":
			return message.summary;
	}
}

/**
 * The last `windowSize` model-visible messages, oldest first with 1-based indexes. System
 * messages are never listed because they cannot be dropped.
 */
export function listDropCandidates(messages: AgentMessage[], windowSize = DROP_WINDOW_SIZE): DropCandidate[] {
	const visible = messages.filter((message) => message.role !== "system");
	return visible.slice(-windowSize).map((message, offset) => ({
		message,
		index: offset + 1,
		role: message.role === "toolResult" ? `toolResult ${message.toolName}` : message.role,
		tokens: estimateTokens(message),
		preview: oneLine(previewText(message)),
	}));
}

/** Parse a 1-based index from `/drop <index>` into a 0-based offset in the window. */
export function parseDropIndex(argument: string, count: number): number | undefined {
	const trimmed = argument.trim();
	if (!/^\d+$/.test(trimmed)) return undefined;
	const index = Number(trimmed);
	if (!Number.isSafeInteger(index) || index < 1 || index > count) return undefined;
	return index - 1;
}

/** Resolve `/drop <index>` against a candidate window, or undefined when the index is invalid. */
export function selectDropCandidate(candidates: DropCandidate[], argument: string): DropCandidate | undefined {
	const offset = parseDropIndex(argument, candidates.length);
	return offset === undefined ? undefined : candidates[offset];
}
