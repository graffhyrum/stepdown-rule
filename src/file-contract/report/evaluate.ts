import { readOwned_src_engine_types } from "../../engine/types/access";
import { readOwned_src_file_contract_types } from "../types/contract";
import { allowedCount, buildSeedBaseline, pruneMissingKeys } from "../baseline/model";
import { writeBaselineIfChanged } from "../baseline/io";
import type { BaselineDocument } from "../types/baseline";
import { buildQualityReport } from "./quality-report";
import type { AnalysisResult } from "../../engine/types/violations";
import type { QualityReport, QualityReportFile } from "../types/report";

export type EvaluateOptions = {
	baselineOnDisk: BaselineDocument | null;
	effectiveBaseline: BaselineDocument | null;
	reportKeys: string[];
	violationCountByFile: Map<string, number>;
	updateBaseline: boolean;
	seed: boolean;
	fullScan: boolean;
	baselinePath: string;
};

export type EvaluateResult = {
	exitCode: number;
	report: QualityReport;
	seedBaseline?: BaselineDocument;
};

export async function evaluateAgainstBaseline(opts: EvaluateOptions) {
	const rows = buildReportRows(opts.reportKeys, opts.violationCountByFile, opts.effectiveBaseline);
	const failed = rows.some((r) => readOwned_src_file_contract_types(r, "status") === "fail");
	const exitCode = failed ? 1 : 0;
	const report = buildQualityReport(rows, exitCode);

	if (opts.seed) {
		return {
			exitCode: 0,
			report,
			seedBaseline: buildSeedBaseline(opts.violationCountByFile)
		};
	}

	if (opts.updateBaseline && opts.effectiveBaseline) {
		if (failed) {
			return { exitCode: 1, report };
		}

		let next = {
			...opts.effectiveBaseline,
			files: { ...readOwned_src_file_contract_types(opts.effectiveBaseline, "files") }
		};

		for (const row of rows) {
			const previous = next.files[readOwned_src_file_contract_types(row, "path")];

			if (readOwned_src_file_contract_types(row, "violations") > 0) {
				if (
					previous === undefined ||
					readOwned_src_file_contract_types(row, "violations") < previous
				) {
					next.files[readOwned_src_file_contract_types(row, "path")] =
						readOwned_src_file_contract_types(row, "violations");
				}
			} else if (previous !== undefined) {
				delete next.files[readOwned_src_file_contract_types(row, "path")];
			}
		}

		if (opts.fullScan) {
			const existing = new Set(opts.reportKeys);

			next = pruneMissingKeys(next, existing);
		}

		await writeBaselineIfChanged(opts.baselinePath, next);
	}

	return { exitCode, report };
}

function buildReportRows(
	reportKeys: string[],
	violationCountByFile: Map<string, number>,
	baseline: BaselineDocument | null
) {
	return reportKeys.map((filePath) => {
		const violations = violationCountByFile.get(filePath) ?? 0;
		const baselineCount = allowedCount(baseline, filePath);
		const status = violations <= baselineCount ? "ok" : "fail";

		return {
			path: filePath,
			violations,
			baseline: baselineCount,
			status
		} satisfies QualityReportFile;
	});
}

export function exitCodeWithoutBaseline(
	violationCountByFile: Map<string, number>,
	reportKeys: string[]
) {
	for (const key of reportKeys) {
		if ((violationCountByFile.get(key) ?? 0) > 0) return 1;
	}

	return 0;
}

export function buildViolationCountMap(results: AnalysisResult[]) {
	const map = new Map<string, number>();

	for (const result of results) {
		map.set(readOwned_src_engine_types(result, "file"), violationCountForFile(result));
	}

	return map;
}

export function readOwned_src_file_contract_report_evaluate<T extends object, K extends keyof T>(
	value: T,
	key: K
) {
	return value[key];
}

function violationCountForFile(result: AnalysisResult) {
	return (
		readOwned_src_engine_types(result, "violations").length +
		readOwned_src_engine_types(result, "nestedFunctionViolations").length +
		readOwned_src_engine_types(result, "circularDependencies").length
	);
}
