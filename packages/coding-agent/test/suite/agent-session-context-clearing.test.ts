import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it } from "vitest";
import { SessionManager } from "../../src/core/session-manager.ts";
import { createHarness, type Harness } from "./harness.ts";

function appendToolResult(session: SessionManager, callId: string, text: string): string {
	return session.appendMessage({
		role: "toolResult",
		toolCallId: callId,
		toolName: "read",
		content: [{ type: "text", text }],
		isError: false,
		timestamp: Date.now(),
	});
}

describe("AgentSession context clearing", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("persists one omission per old result and keeps newer results", async () => {
		const sessionManager = SessionManager.inMemory();
		const oldCall = fauxToolCall("read", { path: "old.txt" }, { id: "old-call" });
		const oldAssistantId = sessionManager.appendMessage(fauxAssistantMessage(oldCall, { stopReason: "toolUse" }));
		const oldResultId = appendToolResult(sessionManager, oldCall.id, "old output");
		sessionManager.appendContextEdit(oldAssistantId, null);
		const recentCall = fauxToolCall("read", { path: "recent.txt" }, { id: "recent-call" });
		sessionManager.appendMessage(fauxAssistantMessage(recentCall, { stopReason: "toolUse" }));
		appendToolResult(sessionManager, recentCall.id, "recent output");

		const harness = await createHarness({
			sessionManager,
			settings: { contextClearing: { enabled: true, keepRecentToolResults: 1 } },
		});
		harnesses.push(harness);

		harness.setResponses([fauxAssistantMessage("done"), fauxAssistantMessage("again")]);
		await harness.session.prompt("first");
		await harness.session.prompt("second");

		const edits = sessionManager
			.getBranch()
			.filter((entry) => entry.type === "context_edit" && entry.targetId === oldResultId);
		expect(edits).toHaveLength(1);
		const projectedResults = sessionManager
			.buildSessionProjection()
			.messages.filter((message) => message.role === "toolResult");
		expect(projectedResults.map((message) => message.toolCallId)).toEqual([recentCall.id]);
	});
});
