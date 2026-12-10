/**
 * Runs the pi CLI from source in an isolated workspace for host evals.
 */

import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHarness, type Harness } from "vitest-evals/harness";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(packageRoot, "../..");
const cliPath = join(repositoryRoot, "packages/coding-agent/src/cli.ts");
const sourceResolverUrl = pathToFileURL(
	join(repositoryRoot, "packages/coding-agent/src/experimental/source-resolver.ts"),
).href;

export type PiCliHarnessInput = {
	args: readonly string[];
	/** Workspace files written verbatim before the CLI starts. */
	files?: Readonly<Record<string, string>>;
	/** Workspace files copied from fixtures: destination relative path to absolute source path. */
	copies?: Readonly<Record<string, string>>;
};

export type PiCliHarnessOutput = {
	exitCode: number;
	stdout: string;
	stderr: string;
};

function resolveWorkspacePath(workspace: string, name: string): string {
	if (!name || isAbsolute(name)) throw new TypeError(`Invalid CLI fixture path: ${name}`);
	const path = resolve(workspace, name);
	const pathFromWorkspace = relative(workspace, path);
	if (pathFromWorkspace === ".." || pathFromWorkspace.startsWith(`..${sep}`) || isAbsolute(pathFromWorkspace)) {
		throw new TypeError(`CLI fixture escapes the workspace: ${name}`);
	}
	return path;
}

async function seedWorkspace(input: PiCliHarnessInput, workspace: string): Promise<void> {
	for (const [name, content] of Object.entries(input.files ?? {})) {
		const path = resolveWorkspacePath(workspace, name);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, content, { mode: 0o600 });
	}
	for (const [name, source] of Object.entries(input.copies ?? {})) {
		const path = resolveWorkspacePath(workspace, name);
		await mkdir(dirname(path), { recursive: true });
		await copyFile(source, path);
	}
}

function isolatedEnvironment(home: string, agentDir: string): NodeJS.ProcessEnv {
	const environment: NodeJS.ProcessEnv = {
		...process.env,
		HOME: home,
		USERPROFILE: home,
		PI_CODING_AGENT_DIR: agentDir,
		PI_OFFLINE: "1",
		PI_SKIP_VERSION_CHECK: "1",
	};
	delete environment.PI_SESSION_DIR;
	for (const name of Object.keys(environment)) {
		if (name.startsWith("PI_EVAL_")) delete environment[name];
	}
	return environment;
}

export function runPiCliProcess(
	args: readonly string[],
	cwd: string,
	environment: NodeJS.ProcessEnv,
	signal: AbortSignal | undefined,
): Promise<PiCliHarnessOutput> {
	return new Promise((resolvePromise, reject) => {
		const child = spawn(process.execPath, ["--import", sourceResolverUrl, cliPath, ...args], {
			cwd,
			env: environment,
			stdio: ["ignore", "pipe", "pipe"],
		});
		let stdout = "";
		let stderr = "";
		child.stdout.setEncoding("utf8");
		child.stderr.setEncoding("utf8");
		child.stdout.on("data", (chunk: string) => {
			stdout += chunk;
		});
		child.stderr.on("data", (chunk: string) => {
			stderr += chunk;
		});
		const abort = (): void => {
			child.kill("SIGTERM");
		};
		signal?.addEventListener("abort", abort, { once: true });
		child.on("error", (error) => {
			signal?.removeEventListener("abort", abort);
			reject(error);
		});
		child.on("close", (code) => {
			signal?.removeEventListener("abort", abort);
			resolvePromise({ exitCode: code ?? 1, stdout, stderr });
		});
	});
}

/** Creates a host-eval harness that runs the pi CLI from source in an isolated workspace. */
export function createPiCliHarness(options: { name?: string } = {}): Harness<PiCliHarnessInput, PiCliHarnessOutput> {
	return createHarness<PiCliHarnessInput, PiCliHarnessOutput>({
		name: options.name ?? "pi-cli",
		run: async ({ input, signal, setArtifact }) => {
			const root = await mkdtemp(join(tmpdir(), "pi-eval-cli-"));
			const workspace = join(root, "workspace");
			const home = join(root, "home");
			const agentDir = join(home, ".pi", "agent");
			try {
				await Promise.all([mkdir(workspace), mkdir(agentDir, { recursive: true })]);
				await seedWorkspace(input, workspace);
				const result = await runPiCliProcess(input.args, workspace, isolatedEnvironment(home, agentDir), signal);
				setArtifact("cli", { args: [...input.args], exitCode: result.exitCode });
				return {
					output: result,
					events: [
						{ type: "message", role: "user", content: `pi ${input.args.join(" ")}` },
						{ type: "message", role: "assistant", content: result.stdout || result.stderr },
					],
					errors:
						result.exitCode === 0
							? []
							: [{ message: `pi exited with code ${result.exitCode}: ${result.stderr.trim()}` }],
				};
			} finally {
				await rm(root, { recursive: true, force: true });
			}
		},
	});
}
