import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEditTool } from "../src/core/tools/edit.ts";
import { createReadTool } from "../src/core/tools/read.ts";
import { ReadRegistry } from "../src/core/tools/read-registry.ts";
import { createWriteTool } from "../src/core/tools/write.ts";

describe("stale-file guard", () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "pi-stale-guard-"));
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it("refuses an edit after the file changed on disk", async () => {
		const registry = new ReadRegistry();
		const file = join(dir, "edit.txt");
		writeFileSync(file, "original\n");
		await createReadTool(dir, { readRegistry: registry }).execute("read", { path: file });
		writeFileSync(file, "external\n");

		const edit = createEditTool(dir, { readRegistry: registry });
		await expect(
			edit.execute("edit", { path: file, edits: [{ oldText: "external", newText: "edited" }] }),
		).rejects.toThrow(`File ${file} has changed since it was last read. Re-read the file before modifying it.`);
		expect(readFileSync(file, "utf8")).toBe("external\n");
	});

	it("refuses a write after the file changed on disk", async () => {
		const registry = new ReadRegistry();
		const file = join(dir, "write.txt");
		writeFileSync(file, "original\n");
		await createReadTool(dir, { readRegistry: registry }).execute("read", { path: file });
		writeFileSync(file, "external\n");

		const write = createWriteTool(dir, { readRegistry: registry });
		await expect(write.execute("write", { path: file, content: "replacement\n" })).rejects.toThrow(file);
		expect(readFileSync(file, "utf8")).toBe("external\n");
	});

	it("allows an edit when the file is unchanged", async () => {
		const registry = new ReadRegistry();
		const file = join(dir, "unchanged.txt");
		writeFileSync(file, "original\n");
		await createReadTool(dir, { readRegistry: registry }).execute("read", { path: file });

		const edit = createEditTool(dir, { readRegistry: registry });
		await edit.execute("edit", { path: file, edits: [{ oldText: "original", newText: "edited" }] });
		expect(readFileSync(file, "utf8")).toBe("edited\n");
	});

	it("does not guard files the session never read", async () => {
		const registry = new ReadRegistry();
		const editFile = join(dir, "unread-edit.txt");
		writeFileSync(editFile, "original\n");

		const edit = createEditTool(dir, { readRegistry: registry });
		await edit.execute("edit", { path: editFile, edits: [{ oldText: "original", newText: "edited" }] });
		expect(readFileSync(editFile, "utf8")).toBe("edited\n");

		const writeFile = join(dir, "unread-write.txt");
		writeFileSync(writeFile, "original\n");

		const write = createWriteTool(dir, { readRegistry: registry });
		await write.execute("write", { path: writeFile, content: "written\n" });
		expect(readFileSync(writeFile, "utf8")).toBe("written\n");
	});
});
