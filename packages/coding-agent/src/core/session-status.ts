/**
 * Busy markers of running sessions, one file per session, so a pi process can show which session
 * another pi process in the same directory is currently working on.
 */
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { getAgentDir } from "../config.ts";

export interface SessionStatus {
	readonly pid: number;
	readonly sessionPath: string;
}

const STATUS_DIR_NAME = "session-status";

function statusFile(sessionPath: string, agentDir: string): string {
	const name = basename(sessionPath).replace(/\.jsonl$/i, "");
	return join(agentDir, STATUS_DIR_NAME, `${name}.json`);
}

function isProcessAlive(pid: number): boolean {
	if (pid === process.pid) return true;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// EPERM means the process exists but belongs to another user.
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

/** Publishes that this process works on the session. Best effort: a failure only hides the marker. */
export function markSessionBusy(sessionPath: string, agentDir: string = getAgentDir()): void {
	const file = statusFile(sessionPath, agentDir);
	const status: SessionStatus = { pid: process.pid, sessionPath };
	try {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify(status));
	} catch {
		// A status marker is not worth failing a turn over.
	}
}

/** Removes the marker of this process's session. */
export function clearSessionBusy(sessionPath: string, agentDir: string = getAgentDir()): void {
	try {
		unlinkSync(statusFile(sessionPath, agentDir));
	} catch {
		// The marker may already be gone.
	}
}

/**
 * Reads the markers of sessions other processes are working on, keyed by session file.
 * Markers of dead processes are removed on the way.
 */
export function readBusySessions(agentDir: string = getAgentDir()): Map<string, SessionStatus> {
	const busy = new Map<string, SessionStatus>();
	const dir = join(agentDir, STATUS_DIR_NAME);
	let files: string[];
	try {
		files = readdirSync(dir);
	} catch {
		return busy;
	}
	for (const file of files) {
		if (!file.endsWith(".json")) continue;
		const filePath = join(dir, file);
		const status = readStatus(filePath);
		if (status && isProcessAlive(status.pid)) {
			busy.set(status.sessionPath, status);
			continue;
		}
		try {
			unlinkSync(filePath);
		} catch {
			// Another process may have cleaned it up first.
		}
	}
	return busy;
}

function readStatus(filePath: string): SessionStatus | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(filePath, "utf8"));
	} catch {
		return undefined;
	}
	if (typeof parsed !== "object" || parsed === null) return undefined;
	const { pid, sessionPath } = parsed as Partial<SessionStatus>;
	if (typeof pid !== "number" || !Number.isInteger(pid) || typeof sessionPath !== "string") return undefined;
	return { pid, sessionPath };
}
