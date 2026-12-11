/**
 * Attribution of the assembled system prompt: one chunk per independently sourced
 * piece, in prompt order, each labeled with the file or pseudo-source it came from.
 */

export interface PromptSourceChunk {
	/** File path when the chunk is backed by a file, else a pseudo-source such as `builtin:system-prompt#rules`. */
	source: string;
	text: string;
}

export interface PromptSourceTool {
	name: string;
	/** The path or pseudo-source of the extension that registered the tool. */
	source: string;
	guidelines: string[];
}

export interface PromptSourcesInput {
	preamble: string;
	/** Top-level sections in prompt order, values exactly as stored (wrapped in their tag). */
	sections: ReadonlyArray<readonly [name: string, text: string]>;
	/** Where the preamble came from: a file path or pseudo-source. Omitted for the built-in prompt. */
	preambleSource?: string;
	appendSystemPrompt: readonly string[];
	appendSystemPromptSources: readonly string[];
	tools: readonly PromptSourceTool[];
	/** Names of the tools the prompt declares, for the built-in rule set. */
	selectedTools: readonly string[];
}

const BUILTIN = "builtin:system-prompt";

/** Rules `buildRules()` adds itself, so unmatched rules can still be attributed. */
function builtinRules(toolNames: ReadonlySet<string>): Set<string> {
	const rules = new Set(["Be concise in your responses", "Show file paths clearly when working with files"]);
	const hasBash = toolNames.has("bash");
	const hasPowerShell = toolNames.has("powershell");
	if ((hasBash || hasPowerShell) && !toolNames.has("grep") && !toolNames.has("find") && !toolNames.has("ls")) {
		rules.add(
			hasBash && hasPowerShell
				? "Use bash or PowerShell for file operations like listing, searching, and finding files"
				: hasPowerShell
					? "Use PowerShell for file operations like listing, searching, and finding files"
					: "Use bash for file operations like ls, rg, find",
		);
	}
	return rules;
}

/** The section text without its `<name>` wrapper, as stored in the transcript. */
function unwrapSection(name: string, text: string): string {
	const open = `<${name}>\n`;
	const close = `\n</${name}>`;
	return text.startsWith(open) && text.endsWith(close) ? text.slice(open.length, -close.length) : text;
}

function chunkTools(text: string, toolsByName: ReadonlyMap<string, PromptSourceTool>): PromptSourceChunk[] {
	const chunks: PromptSourceChunk[] = [];
	for (const line of text.split("\n")) {
		const name = /^- ([^:]+): /.exec(line)?.[1];
		const tool = name === undefined ? undefined : toolsByName.get(name);
		chunks.push({ source: tool?.source ?? `${BUILTIN}#tools`, text: line });
	}
	return chunks;
}

function chunkRules(
	text: string,
	tools: readonly PromptSourceTool[],
	toolNames: ReadonlySet<string>,
): PromptSourceChunk[] {
	const builtin = builtinRules(toolNames);
	const chunks: PromptSourceChunk[] = [];
	for (const line of text.split("\n")) {
		if (!line.startsWith("- ")) continue;
		const rule = line.slice(2).trim();
		const tool = tools.find((candidate) => candidate.guidelines.some((guideline) => guideline.trim() === rule));
		const source = tool?.source ?? (builtin.has(rule) ? `${BUILTIN}#rules` : "extension:prompt-guidelines");
		chunks.push({ source, text: line });
	}
	return chunks;
}

function chunkProjectContext(text: string): PromptSourceChunk[] {
	const chunks: PromptSourceChunk[] = [];
	const block = /<project_instructions path="([^"]*)">\n([\s\S]*?)\n<\/project_instructions>/g;
	let offset = 0;
	for (const match of text.matchAll(block)) {
		const header = text.slice(offset, match.index).trim();
		if (header) chunks.push({ source: `${BUILTIN}#project_context`, text: header });
		chunks.push({ source: match[1]!, text: match[2]! });
		offset = match.index + match[0].length;
	}
	const trailing = text.slice(offset).trim();
	if (trailing) chunks.push({ source: `${BUILTIN}#project_context`, text: trailing });
	return chunks;
}

function chunkSkills(text: string): PromptSourceChunk[] {
	const chunks: PromptSourceChunk[] = [];
	const available = text.indexOf("<available_skills>");
	const header = available < 0 ? text : text.slice(0, available);
	if (header.trim()) chunks.push({ source: `${BUILTIN}#skills`, text: header.trim() });
	for (const match of text.matchAll(/ {2}<skill>\n([\s\S]*?)\n {2}<\/skill>/g)) {
		const location = /<location>([^<]*)<\/location>/.exec(match[1]!)?.[1];
		chunks.push({ source: location ?? `${BUILTIN}#skills`, text: match[0] });
	}
	return chunks;
}

function chunkAddendum(input: PromptSourcesInput, text: string): PromptSourceChunk[] {
	if (input.appendSystemPrompt.length === 0 || input.appendSystemPrompt.join("\n\n") !== text) {
		return [{ source: "custom:system-prompt#addendum", text }];
	}
	return input.appendSystemPrompt.map((entry, index) => ({
		source: input.appendSystemPromptSources[index] ?? "cli:--append-system-prompt",
		text: entry,
	}));
}

/**
 * Split the system prompt into chunks in prompt order and say where each came from:
 * a real file for AGENTS.md, skills and file-backed prompt text, a pseudo-source otherwise.
 */
export function describePromptSources(input: PromptSourcesInput): PromptSourceChunk[] {
	const chunks: PromptSourceChunk[] = [];
	const add = (source: string, text: string): void => {
		if (text.trim()) chunks.push({ source, text });
	};
	const toolsByName = new Map(input.tools.map((tool) => [tool.name, tool]));
	const toolNames = new Set(input.selectedTools);

	add(input.preambleSource ?? `${BUILTIN}#preamble`, input.preamble);
	for (const [name, stored] of input.sections) {
		const text = unwrapSection(name, stored);
		switch (name) {
			case "tools":
				for (const chunk of chunkTools(text, toolsByName)) add(chunk.source, chunk.text);
				break;
			case "rules":
				for (const chunk of chunkRules(text, input.tools, toolNames)) add(chunk.source, chunk.text);
				break;
			case "docs":
				add(`${BUILTIN}#docs`, text);
				break;
			case "addendum":
				for (const chunk of chunkAddendum(input, text)) add(chunk.source, chunk.text);
				break;
			case "project_context":
				for (const chunk of chunkProjectContext(text)) add(chunk.source, chunk.text);
				break;
			case "skills":
				for (const chunk of chunkSkills(text)) add(chunk.source, chunk.text);
				break;
			case "cwd":
				add("cwd", text);
				break;
			default:
				add(`custom:system-prompt#${name}`, text);
		}
	}
	return chunks;
}
