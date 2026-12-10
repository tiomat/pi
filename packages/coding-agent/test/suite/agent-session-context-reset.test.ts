import { fauxAssistantMessage } from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it } from "vitest";
import { SessionManager } from "../../src/core/session-manager.ts";
import { createHarness, type Harness } from "./harness.ts";

describe("AgentSession.resetContext", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("appends one reset boundary and hides earlier messages without deleting them", async () => {
		const sessionManager = SessionManager.inMemory();
		sessionManager.appendMessage({ role: "user", content: "old question", timestamp: Date.now() });
		sessionManager.appendMessage(fauxAssistantMessage("old answer"));
		const harness = await createHarness({ sessionManager });
		harnesses.push(harness);
		harness.session.refreshContext();
		expect(harness.session.messages.length).toBeGreaterThan(0);

		harness.session.resetContext("test reset");

		const resets = sessionManager.getEntries().filter((entry) => entry.type === "context_reset");
		expect(resets).toHaveLength(1);
		expect(resets[0]).toMatchObject({ reason: "test reset" });
		expect(harness.session.messages).toEqual([]);
		expect(sessionManager.getBranch().some((entry) => entry.type === "message")).toBe(true);
		expect(
			harness.eventsOfType("entry_appended").filter((event) => event.entry.type === "context_reset"),
		).toHaveLength(1);
	});
});
