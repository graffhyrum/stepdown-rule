const RULE_DESCRIPTIONS: Record<string, string> = {
	stepdown: "Caller-before-callee at module scope",
	nested: "Logic-before-nested-functions inside a body"
};

export function ruleDescription(id: string) {
	return RULE_DESCRIPTIONS[id] ?? id;
}

export function boundedPreview(original: string, fixed: string, maxLines = 40) {
	if (original === fixed) return "";

	const origLines = original.split("\n");
	const fixedLines = fixed.split("\n");
	const out: string[] = [];
	const maxLen = Math.max(origLines.length, fixedLines.length);

	for (let i = 0; i < maxLen && out.length < maxLines; i++) {
		const o = origLines[i];
		const f = fixedLines[i];

		if (o === f) continue;

		if (o !== undefined) out.push(`- ${o}`);

		if (f !== undefined) out.push(`+ ${f}`);
	}

	return out.join("\n");
}
