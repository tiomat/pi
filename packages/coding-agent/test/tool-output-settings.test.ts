import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemorySettingsStorage, SettingsManager } from "../src/core/settings-manager.ts";
import { createReadTool, createReadToolDefinition } from "../src/core/tools/read.ts";
import { DEFAULT_MAX_BYTES, DEFAULT_MAX_LINES } from "../src/core/tools/truncate.ts";

function managerFromSettings(settings: unknown): SettingsManager {
	const storage = new InMemorySettingsStorage();
	storage.withLock("global", () => JSON.stringify(settings));
	return SettingsManager.fromStorage(storage);
}

describe("tool output settings", () => {
	it("keeps the built-in defaults when toolOutput is unset", () => {
		const manager = SettingsManager.inMemory();
		expect(manager.getToolOutputLimits("read")).toEqual({
			maxLines: DEFAULT_MAX_LINES,
			maxBytes: DEFAULT_MAX_BYTES,
		});
		expect(manager.getToolOutputLimits("bash")).toEqual({
			maxLines: DEFAULT_MAX_LINES,
			maxBytes: DEFAULT_MAX_BYTES,
		});
	});

	it("applies global maxLines and maxBytes", () => {
		const manager = SettingsManager.inMemory({ toolOutput: { maxLines: 500, maxBytes: 2048 } });
		expect(manager.getToolOutputLimits("read")).toEqual({ maxLines: 500, maxBytes: 2048 });
		expect(manager.getToolOutputLimits("grep")).toEqual({ maxLines: 500, maxBytes: 2048 });
	});

	it("resolves each field independently from the per-tool value, then the global value", () => {
		const manager = SettingsManager.inMemory({
			toolOutput: { maxLines: 500, maxBytes: 2048, tools: { read: { maxLines: 10 } } },
		});
		expect(manager.getToolOutputLimits("read")).toEqual({ maxLines: 10, maxBytes: 2048 });
		expect(manager.getToolOutputLimits("bash")).toEqual({ maxLines: 500, maxBytes: 2048 });

		manager.applyOverrides({ toolOutput: { tools: { read: { maxBytes: 100 } } } });
		expect(manager.getToolOutputLimits("read")).toEqual({ maxLines: 10, maxBytes: 100 });
	});

	it("merges project settings over user settings per field", () => {
		const storage = new InMemorySettingsStorage();
		storage.withLock("global", () =>
			JSON.stringify({ toolOutput: { maxLines: 3000, tools: { read: { maxBytes: 1000 } } } }),
		);
		storage.withLock("project", () =>
			JSON.stringify({ toolOutput: { maxBytes: 2048, tools: { read: { maxLines: 5 } } } }),
		);
		const manager = SettingsManager.fromStorage(storage);
		expect(manager.getToolOutputLimits("read")).toEqual({ maxLines: 5, maxBytes: 1000 });
		expect(manager.getToolOutputLimits("bash")).toEqual({ maxLines: 3000, maxBytes: 2048 });
	});

	describe.each(["maxLines", "maxBytes"] as const)("global toolOutput.%s", (field) => {
		it.each([0, -1, 1.5, "100", true, null, [], Number.MAX_SAFE_INTEGER + 1])(
			"rejects invalid values: %j",
			(value) => {
				const manager = managerFromSettings({ toolOutput: { [field]: value } });
				expect(() => manager.getToolOutputLimits("read")).toThrow(
					`Invalid toolOutput.${field} setting: ${String(value)}. Expected a positive safe integer.`,
				);
			},
		);
	});

	describe.each(["maxLines", "maxBytes"] as const)("per-tool toolOutput.tools.read.%s", (field) => {
		it.each([0, -1, 1.5, "100", true, null, [], Number.MAX_SAFE_INTEGER + 1])(
			"rejects invalid values: %j",
			(value) => {
				const manager = managerFromSettings({ toolOutput: { tools: { read: { [field]: value } } } });
				expect(() => manager.getToolOutputLimits("read")).toThrow(
					`Invalid toolOutput.tools.read.${field} setting: ${String(value)}. Expected a positive safe integer.`,
				);
			},
		);
	});

	it.each([
		[{ toolOutput: 42 }, "Invalid toolOutput setting: 42. Expected an object."],
		[{ toolOutput: { tools: 42 } }, "Invalid toolOutput.tools setting: 42. Expected an object."],
		[{ toolOutput: { tools: { read: 42 } } }, "Invalid toolOutput.tools.read setting: 42. Expected an object."],
	])("reports malformed settings: %j", (settings, message) => {
		const manager = managerFromSettings(settings);
		expect(() => manager.getToolOutputLimits("read")).toThrow(message);
	});

	it("accepts the smallest allowed limit and the upper bound", () => {
		const manager = SettingsManager.inMemory({
			toolOutput: { maxLines: 1, maxBytes: Number.MAX_SAFE_INTEGER },
		});
		expect(manager.getToolOutputLimits("read")).toEqual({ maxLines: 1, maxBytes: Number.MAX_SAFE_INTEGER });
	});
});

describe("read tool output limits", () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "pi-tool-output-"));
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	function writeLines(): string {
		const file = join(dir, "lines.txt");
		writeFileSync(file, `${Array.from({ length: 5 }, (_, index) => `line ${index + 1}`).join("\n")}\n`);
		return file;
	}

	it("keeps the built-in defaults for tools created without options", async () => {
		const description = createReadToolDefinition(dir).description;
		expect(description).toContain(`${DEFAULT_MAX_LINES} lines or ${DEFAULT_MAX_BYTES / 1024}KB`);

		const result = await createReadTool(dir).execute("read", { path: writeLines() });
		const text = result.content[0]?.type === "text" ? result.content[0].text : "";
		expect(text).toBe("line 1\nline 2\nline 3\nline 4\nline 5\n");
	});

	it("applies limits resolved through settings", async () => {
		const manager = SettingsManager.inMemory({ toolOutput: { tools: { read: { maxLines: 2 } } } });
		const result = await createReadTool(dir, manager.getToolOutputLimits("read")).execute("read", {
			path: writeLines(),
		});
		const text = result.content[0]?.type === "text" ? result.content[0].text : "";
		expect(text.startsWith("line 1\nline 2")).toBe(true);
		expect(text).toContain("[Showing lines 1-2 of");
		expect(text).not.toContain("line 3");
	});
});
