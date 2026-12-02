import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearSessionBusy, markSessionBusy, readBusySessions } from "../src/core/session-status.ts";

describe("session status markers", () => {
	let agentDir: string;

	beforeEach(() => {
		agentDir = mkdtempSync(join(tmpdir(), "pi-session-status-"));
	});

	afterEach(() => {
		rmSync(agentDir, { recursive: true, force: true });
	});

	it("reports sessions this process marked busy and forgets cleared ones", () => {
		const sessionPath = "/sessions/project/2026-12-03_busy.jsonl";

		markSessionBusy(sessionPath, agentDir);
		expect([...readBusySessions(agentDir).keys()]).toEqual([sessionPath]);
		expect(readBusySessions(agentDir).get(sessionPath)?.pid).toBe(process.pid);

		clearSessionBusy(sessionPath, agentDir);
		expect(readBusySessions(agentDir).size).toBe(0);
	});

	it("drops and removes markers of processes that are gone", () => {
		const dir = join(agentDir, "session-status");
		mkdirSync(dir, { recursive: true });
		const statusFile = join(dir, "2026-12-03_dead.json");
		writeFileSync(
			statusFile,
			JSON.stringify({ pid: 2 ** 22 + 12345, sessionPath: "/sessions/project/2026-12-03_dead.jsonl" }),
		);

		expect(readBusySessions(agentDir).size).toBe(0);
		expect(existsSync(statusFile)).toBe(false);
	});

	it("ignores a malformed marker and keeps the other ones", () => {
		const dir = join(agentDir, "session-status");
		markSessionBusy("/sessions/project/live.jsonl", agentDir);
		writeFileSync(join(dir, "broken.json"), "{not json");

		expect([...readBusySessions(agentDir).keys()]).toEqual(["/sessions/project/live.jsonl"]);
	});

	it("reports no sessions when nothing was marked", () => {
		expect(readBusySessions(agentDir).size).toBe(0);
		expect(readdirSync(agentDir)).toEqual([]);
	});
});
