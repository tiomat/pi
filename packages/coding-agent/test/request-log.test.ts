import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appendRequestLog, requestLogDir, requestLogFile } from "../src/core/request-log.ts";

describe("requestLogDir", () => {
	it("is off by default and for explicit off values", () => {
		expect(requestLogDir({}, "/agent")).toBeUndefined();
		expect(requestLogDir({ PI_LOG_REQUESTS: "" }, "/agent")).toBeUndefined();
		expect(requestLogDir({ PI_LOG_REQUESTS: "0" }, "/agent")).toBeUndefined();
		expect(requestLogDir({ PI_LOG_REQUESTS: "false" }, "/agent")).toBeUndefined();
	});

	it("uses the agent requests directory for 1/true", () => {
		expect(requestLogDir({ PI_LOG_REQUESTS: "1" }, "/agent")).toBe(join("/agent", "requests"));
		expect(requestLogDir({ PI_LOG_REQUESTS: "true" }, "/agent")).toBe(join("/agent", "requests"));
	});

	it("accepts a directory path", () => {
		expect(requestLogDir({ PI_LOG_REQUESTS: "/tmp/logs" }, "/agent")).toBe("/tmp/logs");
		expect(requestLogDir({ PI_LOG_REQUESTS: "~/logs" }, "/agent")).toBe(join(homedir(), "logs"));
	});
});

describe("requestLogFile", () => {
	it("makes the session id path-safe", () => {
		expect(requestLogFile("/logs", "a/b c")).toBe("/logs/a_b_c.jsonl");
	});
});

describe("appendRequestLog", () => {
	let root: string | undefined;
	afterEach(() => {
		if (root) rmSync(root, { recursive: true, force: true });
		root = undefined;
	});

	it("appends one JSON line per entry", () => {
		root = mkdtempSync(join(tmpdir(), "request-log-"));
		const file = requestLogFile(root, "s1");
		expect(appendRequestLog(file, { timestamp: "t1", sessionId: "s1", payload: { a: 1 } })).toBe(true);
		expect(appendRequestLog(file, { timestamp: "t2", sessionId: "s1", payload: { a: 2 } })).toBe(true);
		const lines = readFileSync(file, "utf8")
			.trim()
			.split("\n")
			.map((line): unknown => JSON.parse(line));
		expect(lines).toEqual([
			{ timestamp: "t1", sessionId: "s1", payload: { a: 1 } },
			{ timestamp: "t2", sessionId: "s1", payload: { a: 2 } },
		]);
	});

	it("returns false when the log is unwritable", () => {
		expect(appendRequestLog("/dev/null/x.jsonl", { timestamp: "t", sessionId: "s", payload: null })).toBe(false);
	});
});
