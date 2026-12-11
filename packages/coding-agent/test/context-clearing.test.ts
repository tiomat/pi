import type { AssistantMessage, ToolResultMessage } from "@earendil-works/pi-ai";
import { describe, expect, it } from "vitest";
import { selectToolResultsToClear } from "../src/core/context-clearing.ts";
import { SessionManager } from "../src/core/session-manager.ts";
import { InMemorySettingsStorage, SettingsManager } from "../src/core/settings-manager.ts";

function assistantWithCall(callId: string): AssistantMessage {
	return {
		role: "assistant",
		content: [{ type: "toolCall", id: callId, name: "read", arguments: { path: "file.txt" } }],
		api: "faux",
		provider: "faux",
		model: "faux",
		usage: {
			input: 10,
			output: 1,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 11,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason: "toolUse",
		timestamp: Date.now(),
	};
}

function resultFor(callId: string): ToolResultMessage {
	return {
		role: "toolResult",
		toolCallId: callId,
		toolName: "read",
		content: [{ type: "text", text: `output for ${callId}` }],
		isError: false,
		timestamp: Date.now(),
	};
}

function appendPair(session: SessionManager, callId: string): string {
	session.appendMessage(assistantWithCall(callId));
	return session.appendMessage(resultFor(callId));
}

function appendOrphanedResult(session: SessionManager, callId: string): string {
	const assistantId = session.appendMessage(assistantWithCall(callId));
	const resultId = session.appendMessage(resultFor(callId));
	session.appendContextEdit(assistantId, null);
	return resultId;
}

describe("context clearing selection", () => {
	it("clears an old result whose assistant call is no longer projected", () => {
		const session = SessionManager.inMemory();
		session.appendMessage({ role: "user", content: "start", timestamp: Date.now() });
		const oldResultId = appendOrphanedResult(session, "old-call");
		appendPair(session, "recent-call");

		const targets = selectToolResultsToClear(session.buildSessionProjection().entries, 1);

		expect(targets).toEqual([oldResultId]);
	});

	it("keeps a result whose projected assistant call would lose its only result", () => {
		const session = SessionManager.inMemory();
		session.appendMessage({ role: "user", content: "start", timestamp: Date.now() });
		appendPair(session, "old-call");
		appendPair(session, "recent-call");

		const targets = selectToolResultsToClear(session.buildSessionProjection().entries, 1);

		expect(targets).toEqual([]);
	});

	it("keeps the newest results regardless of age", () => {
		const session = SessionManager.inMemory();
		session.appendMessage({ role: "user", content: "start", timestamp: Date.now() });
		const oldestId = appendOrphanedResult(session, "call-1");
		appendOrphanedResult(session, "call-2");
		appendOrphanedResult(session, "call-3");

		const targets = selectToolResultsToClear(session.buildSessionProjection().entries, 2);

		expect(targets).toEqual([oldestId]);
	});

	it("keeps one result for a call when its siblings are old enough to clear", () => {
		const session = SessionManager.inMemory();
		session.appendMessage({ role: "user", content: "start", timestamp: Date.now() });
		session.appendMessage(assistantWithCall("shared-call"));
		const firstResultId = session.appendMessage(resultFor("shared-call"));
		session.appendMessage(resultFor("shared-call"));
		appendPair(session, "recent-call");

		const targets = selectToolResultsToClear(session.buildSessionProjection().entries, 1);

		expect(targets).toEqual([firstResultId]);
	});

	it("never selects a result that already has a context edit", () => {
		const session = SessionManager.inMemory();
		session.appendMessage({ role: "user", content: "start", timestamp: Date.now() });
		const oldResultId = appendOrphanedResult(session, "old-call");
		session.appendContextEdit(oldResultId, null);
		appendOrphanedResult(session, "recent-call");

		const targets = selectToolResultsToClear(session.buildSessionProjection().entries, 1);

		expect(targets).toEqual([]);
	});
	it("clears all candidates at once when the batch is full", () => {
		const session = SessionManager.inMemory();
		session.appendMessage({ role: "user", content: "start", timestamp: Date.now() });
		const first = appendOrphanedResult(session, "call-1");
		const second = appendOrphanedResult(session, "call-2");
		appendPair(session, "recent-call");

		const targets = selectToolResultsToClear(session.buildSessionProjection().entries, 1, {
			batchTokens: 1,
			minResults: 2,
		});

		expect(targets).toEqual([first, second]);
	});

	it("waits until the batch reaches its token and result thresholds", () => {
		const session = SessionManager.inMemory();
		session.appendMessage({ role: "user", content: "start", timestamp: Date.now() });
		appendOrphanedResult(session, "call-1");
		appendOrphanedResult(session, "call-2");
		appendPair(session, "recent-call");
		const entries = session.buildSessionProjection().entries;

		expect(selectToolResultsToClear(entries, 1, { batchTokens: 1_000_000, minResults: 1 })).toEqual([]);
		expect(selectToolResultsToClear(entries, 1, { batchTokens: 1, minResults: 3 })).toEqual([]);
	});
});

describe("context clearing settings", () => {
	function managerFromSettings(settings: unknown): SettingsManager {
		const storage = new InMemorySettingsStorage();
		storage.withLock("global", () => JSON.stringify(settings));
		return SettingsManager.fromStorage(storage);
	}

	it("is disabled and keeps six results by default", () => {
		expect(SettingsManager.inMemory().getContextClearingSettings()).toEqual({
			enabled: false,
			keepRecentToolResults: 6,
			batchTokens: 20000,
			minResults: 1,
		});
	});

	it("accepts enabled and a custom window", () => {
		const manager = SettingsManager.inMemory({
			contextClearing: { enabled: true, keepRecentToolResults: 3, batchTokens: 0, minResults: 2 },
		});
		expect(manager.getContextClearingSettings()).toEqual({
			enabled: true,
			keepRecentToolResults: 3,
			batchTokens: 0,
			minResults: 2,
		});
	});

	it("persists the enabled toggle", async () => {
		const storage = new InMemorySettingsStorage();
		const manager = SettingsManager.fromStorage(storage);
		manager.setContextClearingEnabled(true);
		await manager.flush();
		expect(SettingsManager.fromStorage(storage).getContextClearingSettings().enabled).toBe(true);
	});

	it.each([0, -1, 1.5, "6", true, null, Number.MAX_SAFE_INTEGER + 1])(
		"rejects invalid keepRecentToolResults: %j",
		(value) => {
			const manager = managerFromSettings({ contextClearing: { keepRecentToolResults: value } });
			expect(() => manager.getContextClearingSettings()).toThrow(
				`Invalid contextClearing.keepRecentToolResults setting: ${String(value)}. Expected a positive safe integer.`,
			);
		},
	);

	it.each([42, "yes", null])("rejects an invalid enabled value: %j", (value) => {
		const manager = managerFromSettings({ contextClearing: { enabled: value } });
		expect(() => manager.getContextClearingSettings()).toThrow(
			`Invalid contextClearing.enabled setting: ${String(value)}. Expected a boolean.`,
		);
	});

	it.each([-1, 1.5, "20000", true, null, Number.MAX_SAFE_INTEGER + 1])("rejects invalid batchTokens: %s", (value) => {
		const manager = managerFromSettings({ contextClearing: { batchTokens: value } });
		expect(() => manager.getContextClearingSettings()).toThrow(
			`Invalid contextClearing.batchTokens setting: ${String(value)}. Expected a non-negative safe integer.`,
		);
	});

	it.each([0, -1, 1.5, "2", true, null])("rejects invalid minResults: %s", (value) => {
		const manager = managerFromSettings({ contextClearing: { minResults: value } });
		expect(() => manager.getContextClearingSettings()).toThrow(
			`Invalid contextClearing.minResults setting: ${String(value)}. Expected a positive safe integer.`,
		);
	});

	it("rejects a non-object setting", () => {
		const manager = managerFromSettings({ contextClearing: 42 });
		expect(() => manager.getContextClearingSettings()).toThrow(
			"Invalid contextClearing setting: 42. Expected an object.",
		);
	});
});
