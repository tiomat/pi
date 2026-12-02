import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSession } from "../src/core/agent-session.ts";
import {
	AgentSessionRuntime,
	type AgentSessionServices,
	type CreateAgentSessionRuntimeResult,
} from "../src/core/agent-session-runtime.ts";

/** The parts of an AgentSession the runtime touches; mutable, unlike the real session. */
interface FakeSession {
	sessionFile: string | undefined;
	isStreaming: boolean;
	isCompacting: boolean;
	aborted: number;
	disposed: number;
	shutdowns: number;
	listeners: Set<(event: unknown) => void>;
	emit: (event: { type: string }) => void;
	asSession: () => AgentSession;
}

function makeSession(sessionFile: string | undefined): FakeSession {
	const listeners = new Set<(event: unknown) => void>();
	const fake: FakeSession = {
		sessionFile,
		isStreaming: false,
		isCompacting: false,
		aborted: 0,
		disposed: 0,
		shutdowns: 0,
		listeners,
		emit: (event) => {
			for (const listener of [...listeners]) listener(event);
		},
		asSession: () =>
			({
				get sessionFile() {
					return fake.sessionFile;
				},
				get isStreaming() {
					return fake.isStreaming;
				},
				get isCompacting() {
					return fake.isCompacting;
				},
				extensionRunner: {
					hasHandlers: (event: string) => event === "session_shutdown",
					emit: async () => {
						fake.shutdowns += 1;
						return undefined;
					},
				},
				subscribe: (listener: (event: unknown) => void) => {
					const wrapper = (event: unknown) => listener(event);
					listeners.add(wrapper);
					return () => listeners.delete(wrapper);
				},
				abort: async () => {
					fake.aborted += 1;
				},
				dispose: () => {
					fake.disposed += 1;
				},
			}) as unknown as AgentSession,
	};
	return fake;
}

const services = {
	agentDir: "/tmp/pi-agent-dir",
	cwd: "/tmp/project",
	modelRuntime: { settleCredentialWrites: async () => {} },
} as unknown as AgentSessionServices;

function makeResult(session: FakeSession): CreateAgentSessionRuntimeResult {
	return { session: session.asSession(), services, diagnostics: [] } as unknown as CreateAgentSessionRuntimeResult;
}

describe("runtime session replacement while a turn runs", () => {
	let cwd: string;

	beforeEach(() => {
		cwd = mkdtempSync(join(tmpdir(), "pi-runtime-detach-"));
	});

	afterEach(() => {
		rmSync(cwd, { recursive: true, force: true });
	});

	/** A runtime whose factory hands out the sessions in `next`, with background runs enabled. */
	function makeRuntime(current: FakeSession, next: FakeSession[] = [], keepRunning = true) {
		const runtime = new AgentSessionRuntime(current.asSession(), services, async () => {
			const session = next.shift();
			if (!session) throw new Error("no session left in the factory");
			return makeResult(session);
		});
		runtime.setKeepRunningInBackground(keepRunning);
		return runtime;
	}

	it("keeps a streaming session running instead of aborting it", async () => {
		const currentFile = join(cwd, "current.jsonl");
		const current = makeSession(currentFile);
		current.isStreaming = true;
		const next = makeSession(join(cwd, "next.jsonl"));
		const runtime = makeRuntime(current, [next]);

		await runtime.switchSession(join(cwd, "next.jsonl"));

		expect(runtime.session.sessionFile).toBe(join(cwd, "next.jsonl"));
		expect(current.aborted).toBe(0);
		expect(current.disposed).toBe(0);
		expect(current.shutdowns).toBe(0);
		expect(runtime.isRunningInBackground(currentFile)).toBe(true);
	});

	it("keeps the background session alive after its run settles", async () => {
		const currentFile = join(cwd, "current.jsonl");
		const current = makeSession(currentFile);
		current.isStreaming = true;
		const runtime = makeRuntime(current, [makeSession(join(cwd, "next.jsonl"))]);
		await runtime.switchSession(join(cwd, "next.jsonl"));

		current.isStreaming = false;
		current.emit({ type: "agent_settled" });

		expect(current.disposed).toBe(0);
		expect(runtime.isRunningInBackground(currentFile)).toBe(true);
	});

	it("switches back to the live session instead of reopening it", async () => {
		const currentFile = join(cwd, "current.jsonl");
		const current = makeSession(currentFile);
		current.isStreaming = true;
		const next = makeSession(join(cwd, "next.jsonl"));
		const runtime = makeRuntime(current, [next]);
		await runtime.switchSession(join(cwd, "next.jsonl"));

		// Switching back must not create a runtime for the same file a second time.
		await runtime.switchSession(currentFile);

		expect(runtime.session.sessionFile).toBe(currentFile);
		expect(current.aborted).toBe(0);
		expect(current.disposed).toBe(0);
		expect(current.isStreaming).toBe(true);
		expect(runtime.isRunningInBackground(currentFile)).toBe(false);
		expect(runtime.isRunningInBackground(join(cwd, "next.jsonl"))).toBe(true);
	});

	it("keeps an idle switched-away session live", async () => {
		const current = makeSession(join(cwd, "current.jsonl"));
		const runtime = makeRuntime(current, [makeSession(join(cwd, "next.jsonl"))]);

		await runtime.switchSession(join(cwd, "next.jsonl"));

		expect(current.disposed).toBe(0);
		expect(runtime.isRunningInBackground(join(cwd, "current.jsonl"))).toBe(true);
	});

	it("closes the oldest idle session when too many stay live", async () => {
		const current = makeSession(join(cwd, "session-0.jsonl"));
		const next = Array.from({ length: 10 }, (_, index) => makeSession(join(cwd, `session-${index + 1}.jsonl`)));
		const held: FakeSession[] = [current];
		const runtime = makeRuntime(current, next);

		for (let index = 0; index < 10; index++) {
			await runtime.switchSession(join(cwd, `session-${index + 1}.jsonl`));
			held.push(next[index]!);
		}
		await vi.waitFor(() => expect(held[0]!.disposed).toBe(1));

		expect(runtime.isRunningInBackground(join(cwd, "session-0.jsonl"))).toBe(false);
		expect(runtime.isRunningInBackground(join(cwd, "session-9.jsonl"))).toBe(true);
	});

	it("settles the outgoing session first unless the host opts in", async () => {
		const current = makeSession(join(cwd, "current.jsonl"));
		current.isStreaming = true;
		const runtime = makeRuntime(current, [makeSession(join(cwd, "next.jsonl"))], false);

		await runtime.switchSession(join(cwd, "next.jsonl"));

		expect(current.aborted).toBe(1);
		expect(current.disposed).toBe(1);
		expect(runtime.isRunningInBackground(join(cwd, "current.jsonl"))).toBe(false);
	});

	it("settles the outgoing session first when the host does not keep sessions", async () => {
		const current = makeSession(join(cwd, "current.jsonl"));
		const runtime = makeRuntime(current, [makeSession(join(cwd, "next.jsonl"))], false);

		await runtime.switchSession(join(cwd, "next.jsonl"));

		expect(current.aborted).toBe(1);
		expect(current.disposed).toBe(1);
		expect(runtime.isRunningInBackground(join(cwd, "current.jsonl"))).toBe(false);
	});

	it("disposes the held sessions when the runtime is disposed", async () => {
		const current = makeSession(join(cwd, "current.jsonl"));
		const next = makeSession(join(cwd, "next.jsonl"));
		const runtime = makeRuntime(current, [next]);
		await runtime.switchSession(join(cwd, "next.jsonl"));

		await runtime.dispose();

		expect(current.disposed).toBe(1);
		expect(next.disposed).toBe(1);
	});
});
