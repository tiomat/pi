import { createHash } from "node:crypto";

/** SHA-256 of file content, the hash the stale-file guard records and compares. */
export function hashContent(content: Buffer | string): string {
	return createHash("sha256").update(content).digest("hex");
}

/**
 * Content hashes of the files this session last read or wrote, keyed by absolute path.
 * edit and write refuse to change a file whose content differs from its recorded hash.
 */
export class ReadRegistry {
	private readonly hashes = new Map<string, string>();

	/** The recorded content hash for an absolute path, or undefined when the session never touched it. */
	getHash(absolutePath: string): string | undefined {
		return this.hashes.get(absolutePath);
	}

	/** Record a file's content hash after a successful read or write. */
	setHash(absolutePath: string, hash: string): void {
		this.hashes.set(absolutePath, hash);
	}
}

/**
 * Throw when a file's current content differs from the session's recorded hash.
 * A path the session never read or a file that is already gone is left to the tool's own error behavior,
 * so new-file creation and extension-authored tools keep working unchanged.
 */
export function assertFileUnchanged(
	registry: ReadRegistry | undefined,
	absolutePath: string,
	displayPath: string,
	currentContent: Buffer | undefined,
): void {
	const recordedHash = registry?.getHash(absolutePath);
	if (recordedHash === undefined || currentContent === undefined) return;
	if (hashContent(currentContent) === recordedHash) return;
	throw new Error(`File ${displayPath} has changed since it was last read. Re-read the file before modifying it.`);
}
