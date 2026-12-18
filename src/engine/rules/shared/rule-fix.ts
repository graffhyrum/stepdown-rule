import ts from "typescript";
import { buildRuleContext } from "../../analyzer";
import { summarizeChanges } from "../../graph/change-summary";
import type { ViolationRule } from "./rule-context";
import type { IFileService } from "../../../services/types";
import type { FixResult } from "../../types/fixes";

const defaultPrinter = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });

/**
 * Apply each enabled rule's fix in registry order.
 * Lives outside fixer/pipeline facades so Pipeline can call it without a cycle.
 */
export function fixFileWithRules(params: {
	filePath: string;
	originalContent: string;
	enabledRules: ViolationRule[];
	service: IFileService;
}) {
	const { filePath, originalContent, enabledRules, service } = params;
	let content = originalContent;

	for (const rule of enabledRules) {
		const parsedFile = service.parseContent(content, filePath);
		const ctx = buildRuleContext(parsedFile);
		const violations = rule.analyze(ctx);

		if (violations.length > 0) {
			content = rule.fix(ctx);
		}
	}

	const fixed = hasPrintToPrintChange(originalContent, content, filePath);

	return {
		file: filePath,
		fixed,
		originalContent,
		fixedContent: content,
		changes: fixed
			? summarizeChanges(originalContent, content, filePath, service)
			: { functionsReordered: 0, statementsMoved: 0 },
		errors: []
	} satisfies FixResult;
}

function hasPrintToPrintChange(
	originalContent: string,
	candidateContent: string,
	filePath: string
) {
	// WARNING: Compare printed text, never raw !== printed; formatting-only edits are not changes.
	if (originalContent === candidateContent) return false;

	return printSource(originalContent, filePath) !== printSource(candidateContent, filePath);
}

function printSource(content: string, filePath: string) {
	return defaultPrinter.printFile(
		ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true)
	);
}
