import { describe, expect, it } from "vitest";
import { formatAblationReport, parseJsonModeUsage, summarizeAblation } from "../src/ablation.ts";

function event(message: unknown): string {
	return JSON.stringify({ type: "message_end", message });
}

describe("parseJsonModeUsage", () => {
	it("sums message usage and keeps the last assistant text", () => {
		const stdout = [
			event({
				role: "assistant",
				content: [{ type: "text", text: "first" }],
				usage: { input: 10, output: 5, cacheRead: 30, cacheWrite: 40, cost: { total: 0.1 } },
			}),
			"not json",
			event({
				role: "toolResult",
				content: [],
				usage: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, cost: { total: 0.2 } },
			}),
			event({
				role: "assistant",
				content: [{ type: "text", text: "final" }],
				usage: { input: 5, output: 6, cacheRead: 7, cacheWrite: 8, cost: { total: 0.3 } },
			}),
		].join("\n");

		const usage = parseJsonModeUsage(stdout);

		expect(usage).toMatchObject({
			inputTokens: 16,
			outputTokens: 13,
			cacheReadTokens: 40,
			cacheWriteTokens: 52,
			finalText: "final",
		});
		expect(usage.cost).toBeCloseTo(0.6);
	});

	it("returns zeros for output without usage events", () => {
		expect(parseJsonModeUsage("plain text\n")).toEqual({
			inputTokens: 0,
			outputTokens: 0,
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
			cost: 0,
			finalText: "",
		});
	});
});

describe("summarizeAblation", () => {
	const runs = [
		{
			variant: "base",
			passed: true,
			inputTokens: 100,
			outputTokens: 10,
			cacheReadTokens: 100,
			cacheWriteTokens: 0,
			cost: 0.01,
		},
		{
			variant: "base",
			passed: false,
			inputTokens: 100,
			outputTokens: 10,
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
			cost: 0.01,
		},
		{
			variant: "terse",
			passed: true,
			inputTokens: 50,
			outputTokens: 5,
			cacheReadTokens: 50,
			cacheWriteTokens: 0,
			cost: 0.005,
		},
	];

	it("groups runs by variant and computes pass rate, prompt tokens and cache hit rate", () => {
		const summaries = summarizeAblation(runs);

		expect(summaries).toHaveLength(2);
		expect(summaries[0]).toMatchObject({
			variant: "base",
			runs: 2,
			passed: 1,
			passRate: 0.5,
			promptTokens: 300,
			totalTokens: 320,
		});
		expect(summaries[0].cacheHitRate).toBeCloseTo(1 / 3);
		expect(summaries[0].cost).toBeCloseTo(0.02);
		expect(summaries[1]).toMatchObject({ variant: "terse", runs: 1, passed: 1, promptTokens: 100 });
		expect(summaries[1].cacheHitRate).toBeCloseTo(0.5);
	});

	it("formats a table with deltas against the first variant", () => {
		const report = formatAblationReport(summarizeAblation(runs));

		expect(report).toContain("VARIANT");
		expect(report).toContain("base");
		expect(report).toContain("terse vs base: pass +50%, prompt -200, cache +16.7%, cost -$0.0150");
	});

	it("handles an empty run list", () => {
		expect(summarizeAblation([])).toEqual([]);
		expect(formatAblationReport([])).toBe("No runs.");
	});
});
