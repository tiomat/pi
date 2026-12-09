/** System prompt state reduced to what a mid-session change notice can name: sections and tools. */
export interface SystemPromptState {
	sections: Readonly<Record<string, string>>;
	tools: readonly string[];
}

/**
 * Return the compact transcript notice for a system prompt patch, or undefined when the
 * patch only establishes the initial prompt or changes nothing visible.
 *
 * The notice names sections and tool changes, never the prompt text.
 */
export function formatPromptChangeNotice(previous: SystemPromptState, next: SystemPromptState): string | undefined {
	// The first system message of a session establishes the prompt; only later patches are notices.
	if (Object.keys(previous.sections).length === 0 && previous.tools.length === 0) return undefined;

	const changedSections = Object.keys(next.sections).filter((name) => previous.sections[name] !== next.sections[name]);
	for (const name of Object.keys(previous.sections)) {
		if (!(name in next.sections)) changedSections.push(name);
	}

	const previousTools = new Set(previous.tools);
	const nextTools = new Set(next.tools);
	const addedTools = next.tools.filter((name) => !previousTools.has(name));
	const removedTools = previous.tools.filter((name) => !nextTools.has(name));

	const parts: string[] = [];
	if (changedSections.length > 0) parts.push(changedSections.join(", "));
	if (addedTools.length > 0 || removedTools.length > 0) {
		const tools = [...addedTools.map((name) => `+${name}`), ...removedTools.map((name) => `-${name}`)];
		parts.push(`tools ${tools.join(" ")}`);
	}
	return parts.length > 0 ? `System prompt updated: ${parts.join("; ")}` : undefined;
}
