import { readOwned_src_file_contract_types } from "../types";
import { readOwned_src_file_contract_run_contract_prepare } from "./contract-prepare";
import { readOwned_src_file_contract_scan_selection } from "../scan/selection";
import { readOwned_src_file_contract_report_evaluate } from "../report/evaluate";
import { readOwned_src_engine_rules_shared_reporter } from "../../engine/rules/shared/reporter";
import { runAnalyze, runFix } from "../../cli/io/runners";
import type { Reporter } from "../../engine/rules/shared/reporter";
import type { AnalysisResult, FixResult } from "../../engine/types";
import {
	applyRenamesInMemory,
	assertBaselineAbsent,
	assertBaselinePresent,
	readBaselineFile,
	writeBaselineIfChanged,
} from "../baseline/baseline";
import type { PreparedContract } from "./contract-prepare";
import { handleFatal } from "./contract-usage";
import { evaluateAgainstBaseline, exitCodeWithoutBaseline } from "../report/evaluate";
import { printQualityReport } from "../report/quality-report";
import { discoverFullScanKeys } from "../scan/selection";
import type { BaselineDocument } from "../types";
import { buildViolationCountMap } from "../report/violation-count";

export async function executeContractRun(prepared: PreparedContract): Promise<void> {
	const { options, reportJson, baselinePath, selection, fileService } = prepared;

	try {
		if (readOwned_src_file_contract_types(options, "seed"))
			await assertBaselineAbsent(baselinePath);

		const baselineOnDisk = await readBaseline(baselinePath, reportJson);

		if (readOwned_src_file_contract_types(options, "updateBaseline")) {
			try {
				assertBaselinePresent(baselineOnDisk);
			} catch (error) {
				handleFatal(error, reportJson);
			}
		}

		const effectiveBaseline = await baselineAfterRenames(
			baselineOnDisk,
			readOwned_src_file_contract_run_contract_prepare(prepared, "renamePairs"),
			reportJson,
		);

		const reportKeys = await reportKeysFor(selection, fileService);

		const { analysisResults, fixResults } = await analyzeOrFix(prepared, reportKeys);

		const violationCountByFile = buildViolationCountMap(analysisResults);

		if (readOwned_src_file_contract_types(options, "seed")) {
			await finishSeed(prepared, reportKeys, violationCountByFile);

			return;
		}

		await finishEvaluated(prepared, {
			baselineOnDisk,
			effectiveBaseline,
			reportKeys,
			violationCountByFile,
			analysisResults,
			fixResults,
		});
	} catch (error) {
		handleFatal(error, reportJson);
	}
}

async function readBaseline(
	baselinePath: string,
	reportJson: boolean,
): Promise<BaselineDocument | null> {
	try {
		return await readBaselineFile(baselinePath);
	} catch (error) {
		handleFatal(error, reportJson);
	}
}

async function baselineAfterRenames(
	baselineOnDisk: BaselineDocument | null,
	renamePairs: PreparedContract["renamePairs"],
	reportJson: boolean,
): Promise<BaselineDocument | null> {
	if (!baselineOnDisk || renamePairs.length === 0) return baselineOnDisk;

	try {
		return await applyRenamesInMemory(baselineOnDisk, renamePairs);
	} catch (error) {
		handleFatal(error, reportJson);
	}
}

async function reportKeysFor(
	selection: PreparedContract["selection"],
	fileService: PreparedContract["fileService"],
): Promise<string[]> {
	if (readOwned_src_file_contract_scan_selection(selection, "mode") === "full")
		return discoverFullScanKeys(
			readOwned_src_file_contract_scan_selection(selection, "patterns"),
			fileService,
		);

	return readOwned_src_file_contract_scan_selection(selection, "scopedKeys");
}

async function analyzeOrFix(
	prepared: PreparedContract,
	reportKeys: string[],
): Promise<{ analysisResults: AnalysisResult[]; fixResults: FixResult[] | undefined }> {
	const { command, options, config, fileService, selection } = prepared;
	const legacyPatterns = readOwned_src_file_contract_scan_selection(selection, "patterns");

	if (command === "analyze") {
		return {
			analysisResults: await runAnalyze(legacyPatterns, config, fileService, reportKeys),
			fixResults: undefined,
		};
	}

	const fixResults = await runFix(legacyPatterns, config, fileService, {
		resolvedFiles: reportKeys,
		dryRun: readOwned_src_file_contract_types(options, "dryRun"),
	});

	return {
		analysisResults: await runAnalyze(legacyPatterns, config, fileService, reportKeys),
		fixResults,
	};
}

async function finishSeed(
	prepared: PreparedContract,
	reportKeys: string[],
	violationCountByFile: Map<string, number>,
): Promise<void> {
	const { reportJson, baselinePath, selection } = prepared;

	const seedDoc = readOwned_src_file_contract_report_evaluate(
		await evaluateAgainstBaseline({
			baselineOnDisk: null,
			effectiveBaseline: null,
			reportKeys,
			violationCountByFile,
			updateBaseline: false,
			seed: true,
			fullScan: readOwned_src_file_contract_scan_selection(selection, "mode") === "full",
			baselinePath,
		}),
		"seedBaseline",
	);

	if (seedDoc) await writeBaselineIfChanged(baselinePath, seedDoc);

	if (reportJson) {
		const seeded = await evaluateAgainstBaseline({
			baselineOnDisk: seedDoc ?? null,
			effectiveBaseline: seedDoc ?? null,
			reportKeys,
			violationCountByFile,
			updateBaseline: false,
			seed: false,
			fullScan: readOwned_src_file_contract_scan_selection(selection, "mode") === "full",
			baselinePath,
		});

		printQualityReport({
			...readOwned_src_file_contract_report_evaluate(seeded, "report"),
			exitCode: 0,
			ok: true,
		});

		process.exit(0);
	}

	process.exitCode = 0;
}

async function finishEvaluated(
	prepared: PreparedContract,
	context: {
		baselineOnDisk: BaselineDocument | null;
		effectiveBaseline: BaselineDocument | null;
		reportKeys: string[];
		violationCountByFile: Map<string, number>;
		analysisResults: AnalysisResult[];
		fixResults: FixResult[] | undefined;
	},
): Promise<void> {
	const { options, reportJson, baselinePath, selection, command, reporter, agentsCommand } =
		prepared;

	const evaluated = await evaluateAgainstBaseline({
		baselineOnDisk: context.baselineOnDisk,
		effectiveBaseline: context.effectiveBaseline,
		reportKeys: context.reportKeys,
		violationCountByFile: context.violationCountByFile,
		updateBaseline: Boolean(readOwned_src_file_contract_types(options, "updateBaseline")),
		seed: false,
		fullScan: readOwned_src_file_contract_scan_selection(selection, "mode") === "full",
		baselinePath,
	});

	const exitCode = resolveExitCode({
		baselineOnDisk: context.baselineOnDisk,
		evaluatedExit: readOwned_src_file_contract_report_evaluate(evaluated, "exitCode"),
		violationCountByFile: context.violationCountByFile,
		reportKeys: context.reportKeys,
	});

	if (reportJson) {
		printQualityReport({
			...readOwned_src_file_contract_report_evaluate(evaluated, "report"),
			exitCode,
			ok: exitCode === 0,
		});

		process.exit(exitCode);
	}

	process.exitCode = emitLegacyOutput({
		command,
		analysisResults: context.analysisResults,
		fixResults: context.fixResults,
		reporter,
		options,
		agentsCommand,
		exitCode,
		baselineOnDisk: context.baselineOnDisk,
	});
}

function resolveExitCode(context: {
	baselineOnDisk: BaselineDocument | null;
	evaluatedExit: number;
	violationCountByFile: Map<string, number>;
	reportKeys: string[];
}): number {
	if (context.baselineOnDisk) return context.evaluatedExit;

	return exitCodeWithoutBaseline(context.violationCountByFile, context.reportKeys);
}

function emitLegacyOutput(context: {
	command: "analyze" | "fix";
	analysisResults: AnalysisResult[];
	fixResults?: FixResult[];
	reporter: Reporter;
	options: PreparedContract["options"];
	agentsCommand: string;
	exitCode: number;
	baselineOnDisk: BaselineDocument | null;
}): number {
	const { command, analysisResults, fixResults, reporter, options, agentsCommand, baselineOnDisk } =
		context;

	if (command === "fix" && fixResults) {
		const code = reporter.reportFix(fixResults, {
			dryRun: readOwned_src_file_contract_types(options, "dryRun"),
			includeContent: readOwned_src_file_contract_types(options, "includeContent"),
			command: agentsCommand,
		});

		if (baselineOnDisk) return context.exitCode;

		return code;
	}

	const verbose =
		readOwned_src_file_contract_types(options, "verbose") ||
		readOwned_src_engine_rules_shared_reporter(reporter, "format") === "json";

	const code = reporter.reportAnalyze(analysisResults, {
		verbose,
		includeGraph: readOwned_src_file_contract_types(options, "includeGraph"),
		command: agentsCommand,
	});

	if (baselineOnDisk) return context.exitCode;

	return code;
}
