import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import { describeEval } from "vitest-evals";
import { createPiCliHarness, type PiCliHarnessInput } from "../src/cli-harness.ts";

const evalDirectory = dirname(fileURLToPath(import.meta.url));
const sessionFixture = join(evalDirectory, "fixtures/inspection/session.jsonl");
const instructionsMarker = "INSPECTION_FIXTURE_MARKER: reply with INSPECTION_OK.";
const agentsMd = `# Fixture project\n\n${instructionsMarker}\n`;
const harness = createPiCliHarness({ name: "pi-inspection" });

function sessionInput(args: readonly string[]): PiCliHarnessInput {
	return { args, copies: { "sessions/session.jsonl": sessionFixture } };
}

describeEval("Inspect prompt and sessions", { harness }, (it) => {
	it("prints project instructions with --print-system-prompt", async ({ run }) => {
		const result = await run({
			args: ["--print-system-prompt", "--no-session"],
			files: { "AGENTS.md": agentsMd },
		});

		expect(result.output.exitCode).toBe(0);
		expect(result.output.stdout).toContain(instructionsMarker);
		expect(result.output.stdout).toContain('<project_instructions path="');
		expect(result.output.stdout).toContain('AGENTS.md">');
	});

	it("prints the addendum and prompt sections with --print-system-prompt", async ({ run }) => {
		const result = await run({
			args: [
				"--print-system-prompt",
				"--no-session",
				"--append-system-prompt",
				"INSPECTION_ADDENDUM_MARKER",
			],
			files: { "AGENTS.md": agentsMd },
		});

		expect(result.output.exitCode).toBe(0);
		expect(result.output.stdout).toContain("<tools>");
		expect(result.output.stdout).toContain("<rules>");
		expect(result.output.stdout).toContain("<addendum>\nINSPECTION_ADDENDUM_MARKER\n</addendum>");
	});

	it("lists a stored session with pi sessions list --json", async ({ run }) => {
		const result = await run(sessionInput(["sessions", "list", "--all", "--json", "--session-dir", "sessions"]));

		expect(result.output.exitCode).toBe(0);
		const sessions: unknown = JSON.parse(result.output.stdout);
		expect(sessions).toHaveLength(1);
		expect(sessions).toMatchObject([
			{
				id: "fixture-session",
				cwd: "/fixture/project",
				name: null,
				messageCount: 3,
				firstMessage: "hello",
			},
		]);
	});

	it("reports token and tool statistics with pi sessions stats --json", async ({ run }) => {
		const result = await run(
			sessionInput(["sessions", "stats", "sessions/session.jsonl", "--json", "--session-dir", "sessions"]),
		);

		expect(result.output.exitCode).toBe(0);
		const report: unknown = JSON.parse(result.output.stdout);
		expect(report).toMatchObject({
			session: { id: "fixture-session", cwd: "/fixture/project", name: null },
			stats: {
				messages: 3,
				userMessages: 1,
				assistantMessages: 1,
				toolResults: 1,
				toolCalls: [
					{ name: "bash", calls: 1 },
					{ name: "read", calls: 1 },
				],
				tokens: { input: 310, output: 55, cacheRead: 550, cacheWrite: 0, total: 915 },
				cost: expect.closeTo(0.033, 5),
				compactions: 1,
				branchSummaries: 0,
				contextEdits: 1,
				thinkingChanges: 0,
				modelChanges: [],
				models: [
					{ model: "Tools/summaries", tokens: 245, cost: expect.closeTo(0.021, 5) },
					{ model: "test/test-model", tokens: 670, cost: expect.closeTo(0.012, 5) },
				],
				startedAt: "2026-12-09T10:00:00.000Z",
				endedAt: "2026-12-09T10:00:06.000Z",
			},
		});
	});
});
