import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { fauxAssistantMessage } from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it } from "vitest";
import { SessionManager } from "../../src/core/session-manager.ts";
import { createHarness, type Harness } from "./harness.ts";

describe("AgentSession.omitMessageFromContext", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("persists one omission, skips a duplicate and rejects an unpersisted message", async () => {
		const sessionManager = SessionManager.inMemory();
		const userId = sessionManager.appendMessage({ role: "user", content: "drop me", timestamp: Date.now() });
		sessionManager.appendMessage(fauxAssistantMessage("kept"));

		const harness = await createHarness({ sessionManager });
		harnesses.push(harness);
		harness.session.refreshContext();

		const user = harness.session.messages.find((message) => message.role === "user");
		if (!user) throw new Error("expected a projected user message");

		expect(harness.session.omitMessageFromContext(user)).toBe(true);

		const edits = sessionManager.getEntries().filter((entry) => entry.type === "context_edit");
		expect(edits).toHaveLength(1);
		expect(edits[0]).toMatchObject({ targetId: userId, replacement: null });
		expect(
			harness.eventsOfType("entry_appended").filter((event) => event.entry.type === "context_edit"),
		).toHaveLength(1);
		expect(sessionManager.buildSessionProjection().messages.some((message) => message.role === "user")).toBe(false);
		expect(sessionManager.getBranch().some((entry) => entry.type === "message" && entry.id === userId)).toBe(true);

		expect(harness.session.omitMessageFromContext(user)).toBe(false);
		expect(sessionManager.getEntries().filter((entry) => entry.type === "context_edit")).toHaveLength(1);

		const unpersisted: AgentMessage = { role: "user", content: "never saved", timestamp: 0 };
		expect(harness.session.omitMessageFromContext(unpersisted)).toBe(false);
	});
});
