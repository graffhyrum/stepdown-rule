import { type } from "arktype";

export const AgentsAnalyzeSummarySchema = type({
	files: "number",
	violations: "number",
	circularDependencies: "number"
});

export const AgentsFixSummarySchema = type({
	files: "number",
	fixed: "number",
	failed: "number"
});

export const FixChangesSchema = type({
	functionsReordered: "number",
	statementsMoved: "number"
});

export const AgentsFixResultSchema = type({
	file: "string",
	fixed: "boolean",
	changes: FixChangesSchema,
	summary: "string",
	errors: "string[]",
	preview: "string?",
	originalContent: "string?",
	fixedContent: "string?"
});
