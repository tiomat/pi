import type { Usage } from "@earendil-works/pi-ai/compat";
import { describe, expect, it } from "vitest";
import { summarizeSessionEntries } from "../src/cli/sessions-command.ts";
import type { FileEntry } from "../src/core/session-manager.ts";

function usage(input: number, output: number, cacheRead: number, cost: number): Usage {
	return {
		input,
		output,
		cacheRead,
		cacheWrite: 0,
		totalTokens: input + output + cacheRead,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: cost },
	};
}

const entries: FileEntry[] = [
	{ type: "session", version: 3, id: "s1", timestamp: "2026-12-09T10:00:00.000Z", cwd: "/tmp/project" },
	{
		type: "message",
		id: "a1",
		parentId: null,
		timestamp: "2026-12-09T10:00:01.000Z",
		message: { role: "user", content: "hello", timestamp: 0 },
	},
	{
		type: "message",
		id: "a2",
		parentId: "a1",
		timestamp: "2026-12-09T10:00:02.000Z",
		message: {
			role: "assistant",
			content: [
				{ type: "text", text: "running" },
				{ type: "toolCall", id: "call-1", name: "bash", arguments: { command: "ls" } },
				{ type: "toolCall", id: "call-2", name: "bash", arguments: { command: "pwd" } },
				{ type: "toolCall", id: "call-3", name: "read", arguments: { path: "x" } },
			],
			api: "anthropic-messages",
			provider: "test",
			model: "test-model",
			usage: usage(100, 20, 50, 0.01),
			stopReason: "toolUse",
			timestamp: 0,
		},
	},
	{
		type: "message",
		id: "a3",
		parentId: "a2",
		timestamp: "2026-12-09T10:00:03.000Z",
		message: {
			role: "toolResult",
			toolCallId: "call-1",
			toolName: "bash",
			content: [{ type: "text", text: "file.txt" }],
			isError: false,
			usage: usage(10, 5, 0, 0.001),
			timestamp: 0,
		},
	},
	{
		type: "usage",
		id: "a4",
		parentId: "a3",
		timestamp: "2026-12-09T10:00:04.000Z",
		kind: "cache_warm",
		provider: "test",
		model: "test-model",
		usage: usage(0, 0, 500, 0.002),
	},
	{
		type: "model_change",
		id: "a5",
		parentId: "a4",
		timestamp: "2026-12-09T10:00:05.000Z",
		provider: "other",
		modelId: "other-model",
	},
	{
		type: "thinking_level_change",
		id: "a6",
		parentId: "a5",
		timestamp: "2026-12-09T10:00:06.000Z",
		thinkingLevel: "high",
	},
	{
		type: "context_edit",
		id: "a7",
		parentId: "a6",
		timestamp: "2026-12-09T10:00:07.000Z",
		targetId: "a3",
		replacement: null,
	},
	{
		type: "compaction",
		id: "a8",
		parentId: "a7",
		timestamp: "2026-12-09T10:00:08.000Z",
		summary: "summary",
		firstKeptEntryId: "a1",
		tokensBefore: 1000,
		usage: usage(200, 30, 0, 0.02),
	},
];

describe("summarizeSessionEntries", () => {
	it("counts messages, tool calls and usage across entry kinds", () => {
		const stats = summarizeSessionEntries(entries);

		expect(stats.messages).toBe(3);
		expect(stats.userMessages).toBe(1);
		expect(stats.assistantMessages).toBe(1);
		expect(stats.toolResults).toBe(1);
		expect(stats.toolCalls).toEqual([
			{ name: "bash", calls: 2 },
			{ name: "read", calls: 1 },
		]);
		expect(stats.tokens).toEqual({
			input: 310,
			output: 55,
			cacheRead: 550,
			cacheWrite: 0,
			total: 915,
		});
		expect(stats.cost).toBeCloseTo(0.033);
		expect(stats.cacheHitRate).toBeCloseTo(550 / 860);
		expect(stats.compactions).toBe(1);
		expect(stats.branchSummaries).toBe(0);
		expect(stats.contextEdits).toBe(1);
		expect(stats.thinkingChanges).toBe(1);
		expect(stats.modelChanges).toEqual(["other/other-model"]);
		expect(stats.startedAt).toBe("2026-12-09T10:00:00.000Z");
		expect(stats.endedAt).toBe("2026-12-09T10:00:08.000Z");
	});

	it("attributes usage to models", () => {
		const stats = summarizeSessionEntries(entries);

		expect(stats.models).toEqual([
			{ model: "Tools/summaries", tokens: 245, cost: expect.closeTo(0.021, 5), cacheHitRate: 0 },
			{ model: "test/test-model", tokens: 670, cost: expect.closeTo(0.012, 5), cacheHitRate: 550 / 650 },
		]);
	});
});
