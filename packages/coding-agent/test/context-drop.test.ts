import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { fauxAssistantMessage } from "@earendil-works/pi-ai";
import { describe, expect, it } from "vitest";
import { listDropCandidates, parseDropIndex, selectDropCandidate } from "../src/core/context-drop.ts";

function userMessage(text: string): AgentMessage {
	return { role: "user", content: text, timestamp: 0 };
}

describe("listDropCandidates", () => {
	it("lists non-system messages with 1-based indexes, roles, tokens and previews", () => {
		const assistant = fauxAssistantMessage("assistant reply");
		const messages: AgentMessage[] = [
			{ role: "system", content: "system prompt", timestamp: 0 },
			userMessage("  hello\nworld  "),
			assistant,
			{
				role: "toolResult",
				toolCallId: "call-1",
				toolName: "read",
				content: [{ type: "text", text: "file contents" }],
				isError: false,
				timestamp: 0,
			},
		];

		const candidates = listDropCandidates(messages);

		expect(candidates.map((candidate) => candidate.index)).toEqual([1, 2, 3]);
		expect(candidates.map((candidate) => candidate.role)).toEqual(["user", "assistant", "toolResult read"]);
		expect(candidates[0]?.preview).toBe("hello world");
		expect(candidates[0]?.tokens).toBeGreaterThan(0);
		expect(candidates[2]?.preview).toBe("file contents");
	});

	it("keeps the last 20 messages with the oldest first", () => {
		const messages = Array.from({ length: 25 }, (_, index) => userMessage(`message ${index}`));
		const candidates = listDropCandidates(messages);

		expect(candidates).toHaveLength(20);
		expect(candidates[0]?.message).toBe(messages[5]);
		expect(candidates[19]?.message).toBe(messages[24]);
		expect(candidates[19]?.index).toBe(20);
	});
});

describe("parseDropIndex", () => {
	it("accepts indexes in range", () => {
		expect(parseDropIndex("1", 20)).toBe(0);
		expect(parseDropIndex("20", 20)).toBe(19);
		expect(parseDropIndex(" 2 ", 3)).toBe(1);
	});

	it("rejects non-numeric and out-of-range indexes", () => {
		expect(parseDropIndex("", 20)).toBeUndefined();
		expect(parseDropIndex("abc", 20)).toBeUndefined();
		expect(parseDropIndex("1.5", 20)).toBeUndefined();
		expect(parseDropIndex("0", 20)).toBeUndefined();
		expect(parseDropIndex("21", 20)).toBeUndefined();
	});
});

describe("selectDropCandidate", () => {
	it("selects the message at the requested index", () => {
		const messages = [userMessage("first"), userMessage("second"), userMessage("third")];
		const candidates = listDropCandidates(messages);

		expect(selectDropCandidate(candidates, "2")?.message).toBe(messages[1]);
		expect(selectDropCandidate(candidates, "4")).toBeUndefined();
	});
});
