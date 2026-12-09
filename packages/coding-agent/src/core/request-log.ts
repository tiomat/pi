/**
 * Opt-in log of provider request payloads, enabled with PI_LOG_REQUESTS.
 *
 * One JSONL file per session. Entries hold the exact payload handed to the
 * provider, so the log contains prompts, tool results and file contents.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { resolvePath } from "../utils/paths.ts";

export interface RequestLogEntry {
	timestamp: string;
	sessionId: string;
	payload: unknown;
}

/**
 * Directory to log into, from `PI_LOG_REQUESTS`: `1`/`true` uses
 * `<agentDir>/requests`, any other value is a directory path. Undefined
 * disables logging.
 */
export function requestLogDir(env: Record<string, string | undefined>, agentDir: string): string | undefined {
	const value = env.PI_LOG_REQUESTS?.trim();
	if (!value || value === "0" || value === "false") return undefined;
	if (value === "1" || value === "true") return join(agentDir, "requests");
	return resolve(resolvePath(value));
}

/** Session log file inside `dir`; the id is made path-safe. */
export function requestLogFile(dir: string, sessionId: string): string {
	return join(dir, `${sessionId.replace(/[^A-Za-z0-9._-]/g, "_")}.jsonl`);
}

/** Append one entry. Returns false instead of breaking a request when the log is unwritable. */
export function appendRequestLog(file: string, entry: RequestLogEntry): boolean {
	try {
		mkdirSync(dirname(file), { recursive: true });
		appendFileSync(file, `${JSON.stringify(entry)}\n`);
		return true;
	} catch {
		return false;
	}
}
