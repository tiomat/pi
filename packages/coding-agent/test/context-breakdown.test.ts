import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, SystemMessage, ToolResultMessage, Usage } from "@earendil-works/pi-ai/compat";
import { Type } from "typebox";
import { describe, expect, it } from "vitest";
import { summarizeContext } from "../src/core/context-breakdown.ts";

const usage: Usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

function system(fields: Partial<SystemMessage>): SystemMessage {
	return { role: "system", content: "", timestamp: 0, ...fields };
}

function user(text: string): AgentMessage {
	return { role: "user", content: text, timestamp: 0 };
}

function assistant(text: string): AssistantMessage {
	return {
		role: "assistant",
		content: [{ type: "text", text }],
		api: "anthropic-messages",
		provider: "test",
		model: "test-model",
		usage,
		stopReason: "stop",
		timestamp: 0,
	};
}

function toolResult(toolName: string, text: string): ToolResultMessage {
	return {
		role: "toolResult",
		toolCallId: `call-${toolName}`,
		toolName,
		content: [{ type: "text", text }],
		isError: false,
		timestamp: 0,
	};
}

describe("summarizeContext", () => {
	it("replays system sections and tool declarations across patches", () => {
		const messages: AgentMessage[] = [
			system({
				sections: { tools: "<tools>read</tools>", skills: "<skills>a</skills>" },
				toolsAdded: [
					{ name: "read", description: "read a file", parameters: Type.Object({}) },
					{ name: "write", description: "write a file", parameters: Type.Object({}) },
				],
			}),
			system({
				sections: { skills: null, rules: "<rules>- be concise</rules>" },
				toolsAdded: [{ name: "bash", description: "run", parameters: Type.Object({}) }],
				toolsRemoved: [{ name: "write" }],
			}),
		];

		const breakdown = summarizeContext({ messages, systemPrompt: "You are a coding assistant." });

		expect(breakdown.system.sections.map((section) => section.name).sort()).toEqual(["rules", "tools"]);
		expect(breakdown.tools.map((tool) => tool.name).sort()).toEqual(["bash", "read"]);
	});

	it("groups conversation messages by role and tool results by tool", () => {
		const messages: AgentMessage[] = [
			user("hello"),
			assistant("hi"),
			toolResult("bash", "x".repeat(400)),
			toolResult("bash", "x".repeat(400)),
			toolResult("read", "x".repeat(40)),
		];

		const breakdown = summarizeContext({ messages, systemPrompt: "" });

		expect(breakdown.messages.map((group) => group.name)).toEqual(["user", "assistant", "toolResult"]);
		expect(breakdown.toolResults.map((group) => group.name)).toEqual(["bash", "read"]);
		expect(breakdown.toolResults[0]?.tokens).toBeGreaterThan(breakdown.toolResults[1]?.tokens ?? 0);
		expect(breakdown.conversationTotal).toBe(breakdown.messages.reduce((sum, group) => sum + group.tokens, 0));
	});

	it("keeps the five largest messages, biggest first", () => {
		const messages: AgentMessage[] = [
			user("a"),
			assistant("x".repeat(400)),
			user("x".repeat(800)),
			assistant("x".repeat(1200)),
			user("x".repeat(1600)),
			assistant("x".repeat(2000)),
			user("x".repeat(2400)),
		];

		const breakdown = summarizeContext({ messages, systemPrompt: "" });

		expect(breakdown.largest).toHaveLength(5);
		const tokens = breakdown.largest.map((entry) => entry.tokens);
		expect(tokens).toEqual([...tokens].sort((a, b) => b - a));
		expect(tokens[0]).toBe(600);
	});
});
