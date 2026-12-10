/**
 * Prompt ablation: run one task with several `--append-system-prompt` variants and compare
 * pass rate, prompt tokens and cache hit rate.
 *
 * Usage:
 *   node scripts/ablate-prompt.ts --task "..." [--expect TEXT] \
 *     --variant base --variant terse=prompts/terse.md [--runs 1] \
 *     [--model provider/model] [--json]
 *
 * A variant is `name` or `name=path`; the file's content is passed as the addendum. A run
 * passes when pi exits 0 and, with --expect, the final assistant text contains the text.
 * The real agent directory is used, so provider authentication comes from ~/.pi/agent.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type AblationRun, formatAblationReport, parseJsonModeUsage, summarizeAblation } from "../src/ablation.ts";
import { runPiCliProcess } from "../src/cli-harness.ts";

const { values } = parseArgs({
	options: {
		task: { type: "string" },
		expect: { type: "string" },
		variant: { type: "string", multiple: true },
		runs: { type: "string" },
		model: { type: "string" },
		json: { type: "boolean", default: false },
	},
});

if (!values.task) {
	console.error("Usage: node scripts/ablate-prompt.ts --task <text> [--expect <text>] --variant <name>[=<file>] ...");
	process.exit(2);
}

const variants = (values.variant ?? ["base"]).map((value) => {
	const separator = value.indexOf("=");
	if (separator < 0) return { name: value, addendum: undefined };
	return { name: value.slice(0, separator), addendum: readFileSync(value.slice(separator + 1), "utf8") };
});
const runs = values.runs === undefined ? 1 : Number(values.runs);
if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a positive integer");

const results: AblationRun[] = [];
for (const variant of variants) {
	for (let run = 0; run < runs; run++) {
		const workspace = mkdtempSync(join(tmpdir(), "pi-ablation-"));
		try {
			const args = ["--mode", "json", "-p", "--no-session"];
			if (values.model) args.push("--model", values.model);
			if (variant.addendum) args.push("--append-system-prompt", variant.addendum);
			args.push(values.task);
			const output = await runPiCliProcess(args, workspace, process.env, undefined);
			const usage = parseJsonModeUsage(output.stdout);
			results.push({
				variant: variant.name,
				passed: output.exitCode === 0 && (!values.expect || usage.finalText.includes(values.expect)),
				inputTokens: usage.inputTokens,
				outputTokens: usage.outputTokens,
				cacheReadTokens: usage.cacheReadTokens,
				cacheWriteTokens: usage.cacheWriteTokens,
				cost: usage.cost,
			});
		} finally {
			rmSync(workspace, { recursive: true, force: true });
		}
	}
}

const summaries = summarizeAblation(results);
console.log(values.json ? JSON.stringify({ runs: results, summaries }, null, 2) : formatAblationReport(summaries));
