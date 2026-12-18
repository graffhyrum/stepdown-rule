import { ExitSuccess, ExitViolationsOrFixErrors } from "../../../engine/rules/shared/exit-codes";
import type { AnalysisResult } from "../../../engine/types/violations";
import type { CliErrorPayload } from "../errors";
import { sanitizeForJson, type JsonAnalysisResult } from "../json";
import { countAnalysisSummary } from "./analyze";
import { exitCodeFromErrors } from "./exit";
import { countFixSummary, type AgentsFixResult } from "./results";
import { AGENTS_SCHEMA_VERSION, type AgentsEnvelope } from "./types";

export function buildFixEnvelope(
	command: string,
	results: AgentsFixResult[],
	errors: CliErrorPayload[],
	fixFailed: boolean
) {
	const summary = countFixSummary(results);
	const exitCode = resolveEnvelopeExitCode(errors, fixFailed);

	return {
		schemaVersion: AGENTS_SCHEMA_VERSION,
		command,
		ok: exitCode === ExitSuccess,
		exitCode,
		summary,
		results,
		errors
	};
}

export function buildAnalyzeEnvelope(
	command: string,
	results: AnalysisResult[],
	errors: CliErrorPayload[],
	includeGraph: boolean
) {
	const summary = countAnalysisSummary(results);
	const exitCode = resolveEnvelopeExitCode(errors, summary.violations > 0);

	return {
		schemaVersion: AGENTS_SCHEMA_VERSION,
		command,
		ok: exitCode === ExitSuccess,
		exitCode,
		summary,
		results: sanitizeForJson(results, includeGraph),
		errors
	} satisfies AgentsEnvelope<JsonAnalysisResult>;
}

export function emitAgentsJson<T>(envelope: AgentsEnvelope<T>) {
	process.stdout.write(`${JSON.stringify(envelope)}\n`);

	return envelope.exitCode;
}

function resolveEnvelopeExitCode(errors: CliErrorPayload[], failed: boolean) {
	if (errors.length > 0) return exitCodeFromErrors(errors);

	if (failed) return ExitViolationsOrFixErrors;

	return ExitSuccess;
}
