import { describe, expect, it } from "vitest";
import { describePromptSources, type PromptSourcesInput } from "../src/core/prompt-sources.ts";

function input(overrides: Partial<PromptSourcesInput> = {}): PromptSourcesInput {
	return {
		preamble: "You are a test agent.",
		sections: [],
		appendSystemPrompt: [],
		appendSystemPromptSources: [],
		tools: [],
		selectedTools: [],
		...overrides,
	};
}

describe("describePromptSources", () => {
	it("labels the preamble with the prompt file or a pseudo-source", () => {
		expect(describePromptSources(input())).toEqual([
			{ source: "builtin:system-prompt#preamble", text: "You are a test agent." },
		]);
		expect(describePromptSources(input({ preambleSource: "/prompts/agent.md" }))[0]?.source).toBe(
			"/prompts/agent.md",
		);
		expect(describePromptSources(input({ preamble: "" }))).toEqual([]);
	});

	it("attributes tool lines and rules to the tools that declared them", () => {
		const chunks = describePromptSources(
			input({
				tools: [
					{
						name: "read",
						source: "builtin:read",
						guidelines: ["Use read to examine files instead of cat or sed."],
					},
					{ name: "goal", source: "/ext/goal/index.ts", guidelines: ["Never infer persistent goals."] },
				],
				selectedTools: ["read", "goal"],
				sections: [
					[
						"tools",
						"<tools>\n- read: read files\n- goal: manage goals\nAdditional tools may be available.\n</tools>",
					],
					[
						"rules",
						"<rules>\n- Use read to examine files instead of cat or sed.\n- Never infer persistent goals.\n- Be concise in your responses\n- Mystery rule\n</rules>",
					],
				],
			}),
		);

		expect(chunks.slice(1)).toEqual([
			{ source: "builtin:read", text: "- read: read files" },
			{ source: "/ext/goal/index.ts", text: "- goal: manage goals" },
			{ source: "builtin:system-prompt#tools", text: "Additional tools may be available." },
			{ source: "builtin:read", text: "- Use read to examine files instead of cat or sed." },
			{ source: "/ext/goal/index.ts", text: "- Never infer persistent goals." },
			{ source: "builtin:system-prompt#rules", text: "- Be concise in your responses" },
			{ source: "extension:prompt-guidelines", text: "- Mystery rule" },
		]);
	});

	it("splits project context by file and skills by location", () => {
		const chunks = describePromptSources(
			input({
				sections: [
					[
						"project_context",
						'<project_context>\nProject-specific instructions and guidelines:\n\n<project_instructions path="/p/AGENTS.md">\nAAA\n</project_instructions>\n\n<project_instructions path="/q/AGENTS.md">\nBBB\n</project_instructions>\n</project_context>',
					],
					[
						"skills",
						"<skills>\nHeader\n\n<available_skills>\n  <skill>\n    <name>s</name>\n    <description>d</description>\n    <location>/s/SKILL.md</location>\n  </skill>\n</available_skills>\n</skills>",
					],
					["cwd", "<cwd>\n/workspace\n</cwd>"],
				],
			}),
		);

		expect(chunks.slice(1)).toEqual([
			{ source: "builtin:system-prompt#project_context", text: "Project-specific instructions and guidelines:" },
			{ source: "/p/AGENTS.md", text: "AAA" },
			{ source: "/q/AGENTS.md", text: "BBB" },
			{ source: "builtin:system-prompt#skills", text: "Header" },
			{
				source: "/s/SKILL.md",
				text: "  <skill>\n    <name>s</name>\n    <description>d</description>\n    <location>/s/SKILL.md</location>\n  </skill>",
			},
			{ source: "cwd", text: "/workspace" },
		]);
	});

	it("pairs appended prompt text with its source files", () => {
		const chunks = describePromptSources(
			input({
				sections: [["addendum", "<addendum>\nfirst\n\nsecond\n</addendum>"]],
				appendSystemPrompt: ["first", "second"],
				appendSystemPromptSources: ["/a.md"],
			}),
		);

		expect(chunks.slice(1)).toEqual([
			{ source: "/a.md", text: "first" },
			{ source: "cli:--append-system-prompt", text: "second" },
		]);
	});

	it("labels unknown sections as custom", () => {
		const chunks = describePromptSources(input({ sections: [["epic", "<epic>\nEPIC\n</epic>"]] }));

		expect(chunks.slice(1)).toEqual([{ source: "custom:system-prompt#epic", text: "EPIC" }]);
	});
});
