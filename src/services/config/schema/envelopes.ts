import { type } from "arktype";
import {
	AgentsAnalyzeSummarySchema,
	AgentsFixResultSchema,
	AgentsFixSummarySchema
} from "./agents";
import { CliErrorSchema } from "./errors";

export const AgentsAnalyzeEnvelopeSchema = type({
	schemaVersion: "number",
	command: "string",
	ok: "boolean",
	exitCode: "number",
	summary: AgentsAnalyzeSummarySchema,
	results: "unknown[]",
	errors: CliErrorSchema.array()
});

export const AgentsFixEnvelopeSchema = type({
	schemaVersion: "number",
	command: "string",
	ok: "boolean",
	exitCode: "number",
	summary: AgentsFixSummarySchema,
	results: AgentsFixResultSchema.array(),
	errors: CliErrorSchema.array()
});

export const AgentsAnalyzeEnvelopeJsonSchema = AgentsAnalyzeEnvelopeSchema.toJsonSchema();
export const AgentsFixEnvelopeJsonSchema = AgentsFixEnvelopeSchema.toJsonSchema();
