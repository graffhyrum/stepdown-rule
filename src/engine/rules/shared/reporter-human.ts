import { readOwned_src_engine_types } from "../../types";
import picocolors from "picocolors";
import type { CliErrorPayload } from "../../../cli/io/errors";
import { sanitizeForJson } from "../../../cli/io/json";
import {
	boundedPreview,
	buildAnalyzeEnvelope,
	buildFixEnvelope,
	emitAgentsJson,
	exitCodeFromErrors,
	fixResultsIndicateFailure,
	toAgentsFixResults,
} from "../../../cli/io/output";
import type { AnalysisResult, FixResult } from "../../types";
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

export function createHumanReporter(): Reporter {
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
		},
	};
}

function outputFixResults(results: FixResult[], dryRun: boolean): void {
	const changedFiles = results.filter((result) => readOwned_src_engine_types(result, "fixed"));
	const failedFiles = results.filter(
		(result) =>
			!readOwned_src_engine_types(result, "fixed") &&
			readOwned_src_engine_types(result, "errors").length > 0,
	);
	for (const result of changedFiles) {
		console.log(formatFixResult(result, dryRun));
		if (dryRun) {
			const preview = boundedPreview(
				readOwned_src_engine_types(result, "originalContent"),
				readOwned_src_engine_types(result, "fixedContent"),
			);
			if (preview) {
				console.log(preview);
			}
		}
	}
	for (const result of failedFiles) {
		console.log(formatFixResult(result, dryRun));
	}
	if (changedFiles.length === 0 && failedFiles.length === 0) {
		console.log(picocolors.green("✓ No files needed fixing"));
	}
}

function formatFixResult(result: FixResult, dryRun: boolean): string {
	if (readOwned_src_engine_types(result, "fixed")) {
		const verb = dryRun ? "Would fix" : "Fixed";
		return picocolors.green(
			`✓ ${verb}: ${readOwned_src_engine_types(result, "file")} (reordered ${readOwned_src_engine_types(result, "reordered")} functions)`,
		);
	}
	const errors = readOwned_src_engine_types(result, "errors")
		.map((error) => picocolors.red(`  ${error}`))
		.join("\n");
	return (
		picocolors.red(`✗ Failed: ${readOwned_src_engine_types(result, "file")}`) +
		(errors ? `\n${errors}` : "")
	);
}

function countAnalysisResults(results: AnalysisResult[]): {
	violationCount: number;
	totalFiles: number;
	circularCount: number;
} {
	let violationCount = 0;
	let circularCount = 0;
	for (const result of results) {
		violationCount +=
			readOwned_src_engine_types(result, "violations").length +
			readOwned_src_engine_types(result, "nestedFunctionViolations").length;
		circularCount += readOwned_src_engine_types(result, "circularDependencies").length;
	}
	return { violationCount, totalFiles: results.length, circularCount };
}

function printFormattedResults(results: AnalysisResult[], verbose: boolean): void {
	for (const result of results) {
		const formatted = formatAnalysisResult(result, verbose);
		if (formatted) {
			console.log(formatted);
		}
	}
}

function printAnalysisSummary(counts: ReturnType<typeof countAnalysisResults>): void {
	const { violationCount, totalFiles, circularCount } = counts;
	if (violationCount === 0 && circularCount === 0) {
		console.log(
			picocolors.green(
				`✓ ${totalFiles} file${totalFiles === 1 ? "" : "s"} analyzed, no violations`,
			),
		);
		return;
	}
	const parts: string[] = [];
	if (violationCount > 0)
		parts.push(`${violationCount} violation${violationCount === 1 ? "" : "s"}`);
	if (circularCount > 0)
		parts.push(`${circularCount} circular dependenc${circularCount === 1 ? "y" : "ies"}`);
	console.log(picocolors.yellow(`\nFound ${parts.join(" and ")} in ${totalFiles} files`));
}

function formatAnalysisResult(result: AnalysisResult, verbose = false): string | null {
	if (
		readOwned_src_engine_types(result, "violations").length === 0 &&
		readOwned_src_engine_types(result, "nestedFunctionViolations").length === 0 &&
		!verbose &&
		readOwned_src_engine_types(result, "circularDependencies").length === 0
	) {
		return null;
	}
	const lines: string[] = [];
	for (const violation of readOwned_src_engine_types(result, "violations")) {
		lines.push(formatViolation(readOwned_src_engine_types(result, "file"), violation));
	}
	for (const violation of readOwned_src_engine_types(result, "nestedFunctionViolations")) {
		lines.push(
			formatNestedFunctionViolation(readOwned_src_engine_types(result, "file"), violation),
		);
	}
	if (verbose) {
		for (const cycle of readOwned_src_engine_types(result, "circularDependencies")) {
			lines.push(formatCircularDependency(readOwned_src_engine_types(result, "file"), cycle));
		}
	}
	return lines.length > 0 ? lines.join("\n") : null;
}

function formatNestedFunctionViolation(
	file: string,
	violation: AnalysisResult["nestedFunctionViolations"][number],
): string {
	const nestedLine = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "nested"), "position"),
		"line",
	);
	const nestedCol = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "nested"), "position"),
		"column",
	);
	const parentLine = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "parent"), "position"),
		"line",
	);
	const parentCol = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "parent"), "position"),
		"column",
	);
	const header = picocolors.red(
		`${file}:${nestedLine}:${nestedCol} - ${readOwned_src_engine_types(violation, "message")}`,
	);
	const detail = picocolors.gray(`  parent function: ${file}:${parentLine}:${parentCol}`);
	return `${header}\n${detail}`;
}

function formatCircularDependency(file: string, cycle: string[]): string {
	return picocolors.red(`${file} - Circular dependency: ${cycle.join(" → ")}`);
}

function formatViolation(file: string, violation: AnalysisResult["violations"][number]): string {
	const funcLine = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "function"), "position"),
		"line",
	);
	const funcCol = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "function"), "position"),
		"column",
	);
	const callLine = readOwned_src_engine_types(
		readOwned_src_engine_types(violation, "callSite"),
		"line",
	);
	const callCol = readOwned_src_engine_types(
		readOwned_src_engine_types(violation, "callSite"),
		"column",
	);
	const depLine = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "dependency"), "position"),
		"line",
	);
	const depCol = readOwned_src_engine_types(
		readOwned_src_engine_types(readOwned_src_engine_types(violation, "dependency"), "position"),
		"column",
	);
	const header = picocolors.red(
		`${file}:${funcLine}:${funcCol} - ${readOwned_src_engine_types(violation, "message")}`,
	);
	const callSiteLink = picocolors.gray(`  call site: ${file}:${callLine}:${callCol}`);
	const depLink = picocolors.gray(`  dependency declared at: ${file}:${depLine}:${depCol}`);
	return `${header}\n${callSiteLink}\n${depLink}`;
}

export function createJsonReporter(): Reporter {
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
		},
	};
}

function analysisExitCode(results: AnalysisResult[]): number {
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

export function createAgentsReporter(): Reporter {
	return {
		format: "agents",
		reportAnalyze(results, options = {}) {
			const envelope = buildAnalyzeEnvelope(
				options.command ?? "agents/analyze",
				results,
				options.errors ?? [],
				options.includeGraph ?? false,
			);
			return emitAgentsJson(envelope);
		},
		reportFix(results, options = {}) {
			const agentsResults = toAgentsFixResults(results, {
				dryRun: options.dryRun ?? false,
				includeContent: options.includeContent ?? false,
			});
			const envelope = buildFixEnvelope(
				options.command ?? "agents/fix",
				agentsResults,
				options.errors ?? [],
				fixResultsIndicateFailure(results),
			);
			return emitAgentsJson(envelope);
		},
		reportEarlyFailure(kind, errors, options = {}) {
			if (kind === "analyze") {
				const envelope = buildAnalyzeEnvelope(
					options.command ?? "agents/analyze",
					[],
					errors,
					false,
				);
				return emitAgentsJson(envelope);
			}
			const envelope = buildFixEnvelope(options.command ?? "agents/fix", [], errors, true);
			return emitAgentsJson(envelope);
		},
	};
}
