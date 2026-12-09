import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, SystemMessage, Usage } from "@earendil-works/pi-ai";
import { Container } from "@earendil-works/pi-tui";
import { beforeAll, describe, expect, test, vi } from "vitest";
import type { SessionEntry } from "../src/core/session-manager.ts";
import { InteractiveMode } from "../src/modes/interactive/interactive-mode.ts";
import { getMarkdownTheme, initTheme } from "../src/modes/interactive/theme/theme.ts";
import { stripAnsi } from "../src/utils/ansi.ts";

const usage: Usage = {
	input: 1200,
	output: 345,
	cacheRead: 10000,
	cacheWrite: 2000,
	totalTokens: 13545,
	cost: { input: 0.001, output: 0.002, cacheRead: 0.003, cacheWrite: 0.004, total: 0.01 },
};

const assistantMessage: AssistantMessage = {
	role: "assistant",
	content: [{ type: "text", text: "hello" }],
	api: "anthropic-messages",
	provider: "anthropic",
	model: "claude-fable-5-1",
	usage,
	stopReason: "stop",
	timestamp: 1,
};

type NoticeContext = {
	chatContainer: Container;
	outputPad: number;
	sessionManager: { getBranch(): SessionEntry[] };
};

const addSystemPromptChangeNotice = Reflect.get(InteractiveMode.prototype, "addSystemPromptChangeNotice") as (
	this: NoticeContext,
	message: SystemMessage,
) => void;

function systemEntry(message: SystemMessage): SessionEntry {
	return {
		type: "message",
		id: "system-1",
		parentId: null,
		timestamp: "2025-01-01T00:00:00Z",
		message: message as AgentMessage,
	};
}

describe("InteractiveMode system prompt notices", () => {
	beforeAll(() => initTheme("dark"));

	test("renders a compact notice instead of the prompt text", () => {
		const previous = systemEntry({
			role: "system",
			content: "",
			sections: { rules: "SECRET RULES", skills: "SECRET SKILLS" },
			toolsAdded: [
				{ name: "read", description: "", parameters: {} },
				{ name: "write", description: "", parameters: {} },
			],
			timestamp: 1,
		});
		const fakeThis: NoticeContext = {
			chatContainer: new Container(),
			outputPad: 1,
			sessionManager: { getBranch: () => [previous] },
		};
		Reflect.set(
			fakeThis,
			"getCurrentSystemPromptState",
			Reflect.get(InteractiveMode.prototype, "getCurrentSystemPromptState").bind(fakeThis),
		);

		addSystemPromptChangeNotice.call(fakeThis, {
			role: "system",
			content: "",
			sections: { rules: "NEW RULES", skills: "NEW SKILLS" },
			toolsAdded: [{ name: "bash", description: "", parameters: {} }],
			toolsRemoved: [{ name: "write" }],
			timestamp: 2,
		});

		const output = stripAnsi(fakeThis.chatContainer.render(120).join("\n"));
		expect(output).toContain("System prompt updated: rules, skills; tools +bash -write");
		expect(output).not.toContain("SECRET");
		expect(output).not.toContain("NEW RULES");
	});

	test("does not render a notice for the initial system message", () => {
		const fakeThis: NoticeContext = {
			chatContainer: new Container(),
			outputPad: 1,
			sessionManager: { getBranch: () => [] },
		};
		Reflect.set(
			fakeThis,
			"getCurrentSystemPromptState",
			Reflect.get(InteractiveMode.prototype, "getCurrentSystemPromptState").bind(fakeThis),
		);

		addSystemPromptChangeNotice.call(fakeThis, {
			role: "system",
			content: "",
			sections: { rules: "RULES" },
			timestamp: 1,
		});

		expect(fakeThis.chatContainer.children).toHaveLength(0);
	});
});

describe("InteractiveMode message usage line", () => {
	beforeAll(() => initTheme("dark"));

	test("adds one dim usage line after an assistant message when enabled", () => {
		const fakeThis = {
			chatContainer: new Container(),
			outputPad: 1,
			hiddenThinkingLabel: "Thinking...",
			settingsManager: { getShowMessageUsage: () => true },
			getMarkdownThemeWithSettings: () => getMarkdownTheme(),
			getMarkdownTransformers: () => [],
			ui: { requestRender: vi.fn() },
		};
		Reflect.set(
			fakeThis,
			"addMessageUsageLine",
			Reflect.get(InteractiveMode.prototype, "addMessageUsageLine").bind(fakeThis),
		);

		Reflect.get(InteractiveMode.prototype, "addMessageToChat").call(fakeThis, assistantMessage);

		const output = stripAnsi(fakeThis.chatContainer.render(120).join("\n"));
		expect(output).toContain("hello");
		expect(output).toContain("Usage: 1.2k in, 345 out, 10k cache read, 2.0k cache write, $0.0100");
	});

	test("keeps the transcript unchanged when disabled", () => {
		const fakeThis = {
			chatContainer: new Container(),
			outputPad: 1,
			hiddenThinkingLabel: "Thinking...",
			settingsManager: { getShowMessageUsage: () => false },
			getMarkdownThemeWithSettings: () => getMarkdownTheme(),
			getMarkdownTransformers: () => [],
			ui: { requestRender: vi.fn() },
		};
		Reflect.set(
			fakeThis,
			"addMessageUsageLine",
			Reflect.get(InteractiveMode.prototype, "addMessageUsageLine").bind(fakeThis),
		);

		Reflect.get(InteractiveMode.prototype, "addMessageToChat").call(fakeThis, assistantMessage);

		const output = stripAnsi(fakeThis.chatContainer.render(120).join("\n"));
		expect(output).not.toContain("Usage:");
	});
});
