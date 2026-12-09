import { describe, expect, test } from "vitest";
import { formatPromptChangeNotice } from "../src/core/prompt-change-notice.ts";

describe("formatPromptChangeNotice", () => {
	test("stays silent for the initial system message", () => {
		expect(
			formatPromptChangeNotice(
				{ sections: {}, tools: [] },
				{ sections: { rules: "RULES", skills: "SKILLS" }, tools: ["read", "bash"] },
			),
		).toBeUndefined();
	});

	test("names changed sections without showing their text", () => {
		expect(
			formatPromptChangeNotice(
				{ sections: { rules: "old", skills: "unchanged" }, tools: ["read"] },
				{ sections: { rules: "new", skills: "unchanged" }, tools: ["read"] },
			),
		).toBe("System prompt updated: rules");
	});

	test("names added and removed sections", () => {
		expect(
			formatPromptChangeNotice(
				{ sections: { rules: "unchanged", drop: "removed" }, tools: ["read"] },
				{ sections: { rules: "unchanged", skills: "added" }, tools: ["read"] },
			),
		).toBe("System prompt updated: skills, drop");
	});

	test("names tool additions and removals", () => {
		expect(
			formatPromptChangeNotice(
				{ sections: { rules: "unchanged" }, tools: ["read", "write"] },
				{ sections: { rules: "unchanged" }, tools: ["read", "bash"] },
			),
		).toBe("System prompt updated: tools +bash -write");
	});

	test("combines section and tool changes", () => {
		expect(
			formatPromptChangeNotice(
				{ sections: { rules: "old", skills: "old" }, tools: ["read", "write"] },
				{ sections: { rules: "new", skills: "new" }, tools: ["read", "bash"] },
			),
		).toBe("System prompt updated: rules, skills; tools +bash -write");
	});

	test("has no notice when nothing changed", () => {
		expect(
			formatPromptChangeNotice(
				{ sections: { rules: "same" }, tools: ["read"] },
				{ sections: { rules: "same" }, tools: ["read"] },
			),
		).toBeUndefined();
	});
});
