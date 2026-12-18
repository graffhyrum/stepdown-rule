import { readOwned_src_engine_types } from "../../types/access";
import type { CliErrorPayload } from "../../../cli/io/errors";
import {
	countAnalysisResults,
	outputFixResults,
	printAnalysisSummary,
	printFormattedResults
} from "../../../cli/io/human-format";
import { sanitizeForJson } from "../../../cli/io/json";
import {
	buildAnalyzeEnvelope,
	buildFixEnvelope,
	emitAgentsJson
} from "../../../cli/io/output/envelopes";
import { exitCodeFromErrors } from "../../../cli/io/output/exit";
import { fixResultsIndicateFailure, toAgentsFixResults } from "../../../cli/io/output/results";
import type { AnalysisResult } from "../../types/violations";
import { ExitSuccess, ExitViolationsOrFixErrors } from "./exit-codes";
import type { Reporter } from "./reporter";

export interface AnalyzeReportOptions {
	verbose?: boolean;
	includeGraph?: boolean;
	command?: string;
	errors?: CliErrorPayload[];
}

export interface FixReportOptions {
	dryRun?: boolean;
	includeContent?: boolean;
	command?: string;
	errors?: CliErrorPayload[];
}

export function createHumanReporter() {
	return {
		format: "human",
		reportAnalyze(results, options = {}) {
			const verbose = options.verbose ?? false;
			const counts = countAnalysisResults(results);

			printFormattedResults(results, verbose);

			printAnalysisSummary(counts);

			return counts.violationCount > 0 ? ExitViolationsOrFixErrors : ExitSuccess;
		},
		reportFix(results, options = {}) {
			outputFixResults(results, options.dryRun ?? false);

			return fixResultsIndicateFailure(results) ? ExitViolationsOrFixErrors : ExitSuccess;
		},
		reportEarlyFailure(_kind: "analyze" | "fix", errors: CliErrorPayload[]) {
			return exitCodeFromErrors(errors);
		}
	} satisfies Reporter;
}

export function createJsonReporter() {
	return {
		format: "json",
		reportAnalyze(results, options = {}) {
			console.log(JSON.stringify(sanitizeForJson(results, options.includeGraph ?? true), null, 2));

			return analysisExitCode(results);
		},
		reportFix(results) {
			console.log(JSON.stringify(results, null, 2));

			return fixResultsIndicateFailure(results) ? ExitViolationsOrFixErrors : ExitSuccess;
		},
		reportEarlyFailure(_kind, errors) {
			console.log(JSON.stringify([]));

			return exitCodeFromErrors(errors);
		}
	} satisfies Reporter;
}

function analysisExitCode(results: AnalysisResult[]) {
	for (const result of results) {
		if (
			readOwned_src_engine_types(result, "violations").length > 0 ||
			readOwned_src_engine_types(result, "nestedFunctionViolations").length > 0
		) {
			return ExitViolationsOrFixErrors;
		}
	}

	return ExitSuccess;
}

export function createAgentsReporter() {
	return {
		format: "agents",
		reportAnalyze(results, options = {}) {
			const envelope = buildAnalyzeEnvelope(
				options.command ?? "agents/analyze",
				results,
				options.errors ?? [],
				options.includeGraph ?? false
			);

			return emitAgentsJson(envelope);
		},
		reportFix(results, options = {}) {
			const agentsResults = toAgentsFixResults(results, {
				dryRun: options.dryRun ?? false,
				includeContent: options.includeContent ?? false
			});

			const envelope = buildFixEnvelope(
				options.command ?? "agents/fix",
				agentsResults,
				options.errors ?? [],
				fixResultsIndicateFailure(results)
			);

			return emitAgentsJson(envelope);
		},
		reportEarlyFailure(kind, errors, options = {}) {
			if (kind === "analyze") {
				const envelope = buildAnalyzeEnvelope(
					options.command ?? "agents/analyze",
					[],
					errors,
					false
				);

				return emitAgentsJson(envelope);
			}

			const envelope = buildFixEnvelope(options.command ?? "agents/fix", [], errors, true);

			return emitAgentsJson(envelope);
		}
	} satisfies Reporter;
}
