import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { Container } from "../../tui/src/tui.ts";
import { InteractiveMode } from "../src/modes/interactive/interactive-mode.ts";
import { getMarkdownTheme, initTheme } from "../src/modes/interactive/theme/theme.ts";

function renderAll(container: Container, width = 160): string {
	return container.children
		.flatMap((child) => child.render(width))
		.join("\n")
		.replace(/\u001b\[[0-9;]*m/g, "");
}

const SYSTEM_PROMPT = [
	"You are a test agent.",
	"<rules>",
	"RULE_BODY",
	"</rules>",
	"<skills>",
	"SKILL_BODY",
	"</skills>",
].join("\n");

const MESSAGES: AgentMessage[] = [
	{
		role: "system",
		content: "",
		sections: { rules: "<rules>\nRULE_BODY\n</rules>" },
		toolsAdded: [{ name: "read", description: "read a file", parameters: Type.Object({}) }],
		timestamp: 0,
	},
	{ role: "user", content: "hello", timestamp: 0 },
];

function createThis(
	overrides: {
		messages?: AgentMessage[];
		promptSections?: { preamble: string; sections: Array<[string, string]> };
	} = {},
): any {
	return {
		chatContainer: new Container(),
		session: {
			systemPrompt: SYSTEM_PROMPT,
			messages: overrides.messages ?? MESSAGES,
			getSystemPromptSections: () =>
				overrides.promptSections ?? {
					preamble: "You are a test agent.",
					sections: [["rules", "<rules>\nRULE_BODY\n</rules>"]],
				},
			getActiveToolNames: () => ["read", "bash"],
			getContextUsage: () => ({ tokens: 1000, contextWindow: 10000, percent: 10 }),
			getAllTools: () => [
				{
					name: "read",
					sourceInfo: { path: "builtin:read", source: "builtin" },
					promptGuidelines: ["Use read to examine files instead of cat or sed."],
				},
				{ name: "bash", sourceInfo: { path: "builtin:bash", source: "builtin" }, promptGuidelines: [] },
			],
			resourceLoader: {
				getSystemPrompt: () => undefined,
				getSystemPromptSource: () => undefined,
				getAppendSystemPrompt: () => [],
				getAppendSystemPromptSources: () => [],
				getAgentsFiles: () => ({ agentsFiles: [] }),
			},
		},
		ui: { requestRender: vi.fn() },
		showWarning: vi.fn(),
		getMarkdownThemeWithSettings: () => getMarkdownTheme(),
	};
}

describe("InteractiveMode /prompt", () => {
	beforeAll(() => initTheme("dark"));

	test("prints the whole prompt with sections and active tools", () => {
		const fakeThis = createThis();
		(InteractiveMode as any).prototype.handlePromptCommand.call(fakeThis);

		const output = renderAll(fakeThis.chatContainer);
		expect(output).toContain("System Prompt");
		expect(output).toContain("Sections: preamble, rules, skills");
		expect(output).toContain("Tools: read, bash");
		expect(output).toContain("RULE_BODY");
		expect(output).toContain("SKILL_BODY");
	});

	test("prints one named section", () => {
		const fakeThis = createThis();
		(InteractiveMode as any).prototype.handlePromptCommand.call(fakeThis, "rules");

		const output = renderAll(fakeThis.chatContainer);
		expect(output).toContain("System Prompt: rules");
		expect(output).toContain("RULE_BODY");
		expect(output).not.toContain("SKILL_BODY");
	});

	test("warns on an unknown section", () => {
		const fakeThis = createThis();
		(InteractiveMode as any).prototype.handlePromptCommand.call(fakeThis, "missing");

		expect(fakeThis.showWarning).toHaveBeenCalledWith("Unknown prompt section: missing");
		expect(fakeThis.chatContainer.children).toHaveLength(0);
	});
});

describe("InteractiveMode /prompt sources", () => {
	beforeAll(() => initTheme("dark"));

	test("lists numbered chunks with their sources without a system message in the transcript", () => {
		const fakeThis = createThis({
			messages: [],
			promptSections: {
				preamble: "You are a test agent.",
				sections: [
					["tools", "<tools>\n- read: read files\n- bash: run commands\n</tools>"],
					[
						"rules",
						"<rules>\n- Use read to examine files instead of cat or sed.\n- Be concise in your responses\n</rules>",
					],
					[
						"project_context",
						'<project_context>\nProject-specific instructions and guidelines:\n\n<project_instructions path="/tmp/project/AGENTS.md">\nPROJECT_RULES\n</project_instructions>\n</project_context>',
					],
					[
						"skills",
						"<skills>\nThe following skills provide specialized instructions for specific tasks.\n\n<available_skills>\n  <skill>\n    <name>demo</name>\n    <description>demo skill</description>\n    <location>/tmp/skills/demo/SKILL.md</location>\n  </skill>\n</available_skills>\n</skills>",
					],
					["cwd", "<cwd>\n/tmp/project\n</cwd>"],
				],
			},
		});
		fakeThis.handlePromptSourcesCommand = (InteractiveMode as any).prototype.handlePromptSourcesCommand;
		(InteractiveMode as any).prototype.handlePromptCommand.call(fakeThis, "sources");

		const output = renderAll(fakeThis.chatContainer);
		expect(output).toContain("System Prompt Sources");
		expect(output).toContain("builtin:system-prompt#preamble");
		expect(output).toContain("builtin:read");
		expect(output).toContain("builtin:system-prompt#rules");
		expect(output).toContain("/tmp/project/AGENTS.md");
		expect(output).toContain("/tmp/skills/demo/SKILL.md");
		expect(output).toContain("cwd");
	});
});

describe("InteractiveMode /context", () => {
	beforeAll(() => initTheme("dark"));

	test("shows usage, prompt sections, tools and conversation", () => {
		const fakeThis = createThis();
		(InteractiveMode as any).prototype.handleContextCommand.call(fakeThis);

		const output = renderAll(fakeThis.chatContainer);
		expect(output).toContain("Context");
		expect(output).toContain("1,000 / 10,000 (10.0%)");
		expect(output).toContain("Free: 9,000");
		expect(output).toContain("System prompt");
		expect(output).toContain("rules");
		expect(output).toContain("Tool declarations");
		expect(output).toContain("read");
		expect(output).toContain("Conversation");
		expect(output).toContain("user");
		expect(output).toContain("Largest messages");
	});
});
