/**
 * Selects old tool results whose omission keeps every projected tool call paired.
 */

import type { ProjectedSessionEntry } from "./session-manager.ts";

/**
 * Return the source entry ids of tool results to omit, oldest first.
 *
 * Only results older than the newest `keepRecentToolResults` tool results are candidates. A
 * result that already has a context edit keeps it. A result is skipped when omitting it would
 * leave a projected assistant tool call without any remaining result message, so results are
 * decided in projection order rather than one message at a time.
 */
export function selectToolResultsToClear(
	entries: readonly ProjectedSessionEntry[],
	keepRecentToolResults: number,
): string[] {
	const editedTargets = new Set<string>();
	for (const { sourceEntry } of entries) {
		if (sourceEntry.type === "context_edit") editedTargets.add(sourceEntry.targetId);
	}

	const projectedCalls = new Set<string>();
	const projectedResultCounts = new Map<string, number>();
	for (const { messages } of entries) {
		for (const message of messages) {
			if (message.role === "assistant") {
				for (const block of message.content) {
					if (block.type === "toolCall") projectedCalls.add(block.id);
				}
			} else if (message.role === "toolResult") {
				projectedResultCounts.set(message.toolCallId, (projectedResultCounts.get(message.toolCallId) ?? 0) + 1);
			}
		}
	}

	const results: Array<{ targetId: string; toolCallId: string; visible: boolean }> = [];
	for (const { sourceEntry, messages } of entries) {
		if (sourceEntry.type !== "message" || sourceEntry.message.role !== "toolResult") continue;
		results.push({
			targetId: sourceEntry.id,
			toolCallId: sourceEntry.message.toolCallId,
			visible: messages.some((message) => message.role === "toolResult"),
		});
	}

	const firstRecent = Math.max(0, results.length - keepRecentToolResults);
	const omittedByCall = new Map<string, number>();
	const targets: string[] = [];
	for (const result of results.slice(0, firstRecent)) {
		if (!result.visible || editedTargets.has(result.targetId)) continue;
		const omitted = omittedByCall.get(result.toolCallId) ?? 0;
		// The candidate is still in the projection, so another result message must remain for
		// its call; otherwise the provider has to synthesize one for the unpaired call.
		if (projectedCalls.has(result.toolCallId) && (projectedResultCounts.get(result.toolCallId) ?? 0) - omitted <= 1) {
			continue;
		}
		omittedByCall.set(result.toolCallId, omitted + 1);
		targets.push(result.targetId);
	}
	return targets;
}
