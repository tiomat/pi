/**
 * Aggregates prompt-variant runs (A/B) from JSON-mode pi output: pass rate, prompt tokens
 * and cache hit rate, so a prompt change is judged by numbers instead of taste.
 */

export interface AblationRun {
	variant: string;
	passed: boolean;
	inputTokens: number;
	outputTokens: number;
	cacheReadTokens: number;
	cacheWriteTokens: number;
	cost: number;
}

export interface AblationSummary {
	variant: string;
	runs: number;
	passed: number;
	passRate: number;
	/** Uncached input + cache reads + cache writes. */
	promptTokens: number;
	totalTokens: number;
	cacheHitRate: number;
	cost: number;
}

export interface JsonModeUsage {
	inputTokens: number;
	outputTokens: number;
	cacheReadTokens: number;
	cacheWriteTokens: number;
	cost: number;
	/** Text of the last assistant message, used as the final answer. */
	finalText: string;
}

/** Sum usage from every `message_end` event of a `--mode json` run and keep the last assistant text. */
export function parseJsonModeUsage(stdout: string): JsonModeUsage {
	const usage: JsonModeUsage = {
		inputTokens: 0,
		outputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		cost: 0,
		finalText: "",
	};
	for (const line of stdout.split("\n")) {
		if (!line.trim()) continue;
		let event: unknown;
		try {
			event = JSON.parse(line);
		} catch {
			continue;
		}
		if (!event || typeof event !== "object" || (event as { type?: unknown }).type !== "message_end") continue;
		const message = (event as { message?: unknown }).message;
		if (!message || typeof message !== "object") continue;
		const role = (message as { role?: unknown }).role;
		if (role !== "assistant" && role !== "toolResult") continue;
		const messageUsage = (message as { usage?: unknown }).usage;
		if (messageUsage && typeof messageUsage === "object") {
			const reported = messageUsage as {
				input?: number;
				output?: number;
				cacheRead?: number;
				cacheWrite?: number;
				cost?: { total?: number };
			};
			usage.inputTokens += reported.input ?? 0;
			usage.outputTokens += reported.output ?? 0;
			usage.cacheReadTokens += reported.cacheRead ?? 0;
			usage.cacheWriteTokens += reported.cacheWrite ?? 0;
			usage.cost += reported.cost?.total ?? 0;
		}
		if (role !== "assistant") continue;
		const content = (message as { content?: unknown }).content;
		if (!Array.isArray(content)) continue;
		const text = content
			.filter(
				(block): block is { type: "text"; text: string } =>
					!!block &&
					typeof block === "object" &&
					(block as { type?: unknown }).type === "text" &&
					typeof (block as { text?: unknown }).text === "string",
			)
			.map((block) => block.text)
			.join("");
		if (text) usage.finalText = text;
	}
	return usage;
}

function sum<T>(items: readonly T[], value: (item: T) => number): number {
	let total = 0;
	for (const item of items) total += value(item);
	return total;
}

/** Group runs by variant, preserving first-seen order, and aggregate their metrics. */
export function summarizeAblation(runs: readonly AblationRun[]): AblationSummary[] {
	const grouped = new Map<string, AblationRun[]>();
	for (const run of runs) {
		const list = grouped.get(run.variant);
		if (list) list.push(run);
		else grouped.set(run.variant, [run]);
	}
	return [...grouped].map(([variant, variantRuns]) => {
		const input = sum(variantRuns, (run) => run.inputTokens);
		const output = sum(variantRuns, (run) => run.outputTokens);
		const cacheRead = sum(variantRuns, (run) => run.cacheReadTokens);
		const cacheWrite = sum(variantRuns, (run) => run.cacheWriteTokens);
		const passed = variantRuns.filter((run) => run.passed).length;
		const promptTokens = input + cacheRead + cacheWrite;
		return {
			variant,
			runs: variantRuns.length,
			passed,
			passRate: variantRuns.length > 0 ? passed / variantRuns.length : 0,
			promptTokens,
			totalTokens: promptTokens + output,
			cacheHitRate: promptTokens > 0 ? cacheRead / promptTokens : 0,
			cost: sum(variantRuns, (run) => run.cost),
		};
	});
}

/** One line per variant plus a delta line for every variant after the first (the baseline). */
export function formatAblationReport(summaries: readonly AblationSummary[]): string {
	if (summaries.length === 0) return "No runs.";
	const header = ["VARIANT", "PASS", "PROMPT", "CACHE", "COST"];
	const rows = summaries.map((summary) => [
		summary.variant,
		`${summary.passed}/${summary.runs} (${(summary.passRate * 100).toFixed(0)}%)`,
		summary.promptTokens.toLocaleString("en-US"),
		`${(summary.cacheHitRate * 100).toFixed(1)}%`,
		`$${summary.cost.toFixed(4)}`,
	]);
	const widths = header.map((title, index) => Math.max(title.length, ...rows.map((row) => row[index].length)));
	const render = (row: string[]): string =>
		row
			.map((cell, index) => cell.padEnd(widths[index]))
			.join("  ")
			.trimEnd();
	const lines = [render(header), ...rows.map(render)];
	const baseline = summaries[0];
	const delta = (value: number, renderValue: (absolute: number) => string): string =>
		`${value >= 0 ? "+" : "-"}${renderValue(Math.abs(value))}`;
	for (const summary of summaries.slice(1)) {
		lines.push(
			`${summary.variant} vs ${baseline.variant}: pass ${delta((summary.passRate - baseline.passRate) * 100, (value) => `${value.toFixed(0)}%`)}, prompt ${delta(summary.promptTokens - baseline.promptTokens, (value) => value.toLocaleString("en-US"))}, cache ${delta((summary.cacheHitRate - baseline.cacheHitRate) * 100, (value) => `${value.toFixed(1)}%`)}, cost ${delta(summary.cost - baseline.cost, (value) => `$${value.toFixed(4)}`)}`,
		);
	}
	return lines.join("\n");
}
