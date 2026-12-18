import { readOwned_src_engine_types } from "../../engine/types/access";
import picocolors from "picocolors";
import { boundedPreview } from "./output/text";
import { formatFixChanges } from "./change-format";
import type { AnalysisResult } from "../../engine/types/violations";
import type { CallSite, FunctionInfo } from "../../engine/types/functions";
import type { FixResult } from "../../engine/types/fixes";

export function countAnalysisResults(results: AnalysisResult[]) {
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

export function printFormattedResults(results: AnalysisResult[], verbose: boolean) {
	for (const result of results) {
		const formatted = formatAnalysisResult(result, verbose);

		if (formatted) {
			console.log(formatted);
		}
	}
}

function formatAnalysisResult(result: AnalysisResult, verbose = false) {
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
			formatNestedFunctionViolation(readOwned_src_engine_types(result, "file"), violation)
		);
	}

	if (verbose) {
		for (const cycle of readOwned_src_engine_types(result, "circularDependencies")) {
			lines.push(formatCircularDependency(readOwned_src_engine_types(result, "file"), cycle));
		}
	}

	return lines.length > 0 ? lines.join("\n") : null;
}

function formatViolation(file: string, violation: AnalysisResult["violations"][number]) {
	const func = readOwned_src_engine_types(violation, "function");
	const dependency = readOwned_src_engine_types(violation, "dependency");
	const callSite = readOwned_src_engine_types(violation, "callSite");

	const header = picocolors.red(
		`${functionLocation(file, func)} - ${readOwned_src_engine_types(violation, "message")}`
	);

	const callSiteLink = picocolors.gray(`  call site: ${callSiteLocation(file, callSite)}`);

	const depLink = picocolors.gray(
		`  dependency declared at: ${functionLocation(file, dependency)}`
	);

	return `${header}\n${callSiteLink}\n${depLink}`;
}

function formatNestedFunctionViolation(
	file: string,
	violation: AnalysisResult["nestedFunctionViolations"][number]
) {
	const nested = readOwned_src_engine_types(violation, "nested");
	const parent = readOwned_src_engine_types(violation, "parent");

	const header = picocolors.red(
		`${functionLocation(file, nested)} - ${readOwned_src_engine_types(violation, "message")}`
	);

	const detail = picocolors.gray(`  parent function: ${functionLocation(file, parent)}`);

	return `${header}\n${detail}`;
}

function formatCircularDependency(file: string, cycle: string[]) {
	return picocolors.red(`${file} - Circular dependency: ${cycle.join(" → ")}`);
}

export function printAnalysisSummary(counts: ReturnType<typeof countAnalysisResults>) {
	const { violationCount, totalFiles, circularCount } = counts;

	if (violationCount === 0 && circularCount === 0) {
		console.log(
			picocolors.green(`✓ ${totalFiles} file${totalFiles === 1 ? "" : "s"} analyzed, no violations`)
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

export function outputFixResults(results: FixResult[], dryRun: boolean) {
	const changedFiles = results.filter((result) => readOwned_src_engine_types(result, "fixed"));

	const failedFiles = results.filter(
		(result) =>
			!readOwned_src_engine_types(result, "fixed") &&
			readOwned_src_engine_types(result, "errors").length > 0
	);

	for (const result of changedFiles) {
		console.log(formatFixResult(result, dryRun));

		if (dryRun) {
			const preview = boundedPreview(
				readOwned_src_engine_types(result, "originalContent"),
				readOwned_src_engine_types(result, "fixedContent")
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

function formatFixResult(result: FixResult, dryRun: boolean) {
	if (readOwned_src_engine_types(result, "fixed")) {
		const verb = dryRun ? "Would fix" : "Fixed";
		const summary = formatFixChanges(readOwned_src_engine_types(result, "changes"));
		const detail = summary ? ` (${summary})` : "";

		return picocolors.green(`✓ ${verb}: ${readOwned_src_engine_types(result, "file")}${detail}`);
	}

	const errors = readOwned_src_engine_types(result, "errors")
		.map((error) => picocolors.red(`  ${error}`))
		.join("\n");

	return (
		picocolors.red(`✗ Failed: ${readOwned_src_engine_types(result, "file")}`) +
		(errors ? `\n${errors}` : "")
	);
}

function functionLocation(file: string, func: FunctionInfo) {
	const position = readOwned_src_engine_types(func, "position");

	return `${file}:${readOwned_src_engine_types(position, "line")}:${readOwned_src_engine_types(position, "column")}`;
}

function callSiteLocation(file: string, callSite: CallSite) {
	return `${file}:${readOwned_src_engine_types(callSite, "line")}:${readOwned_src_engine_types(callSite, "column")}`;
}
