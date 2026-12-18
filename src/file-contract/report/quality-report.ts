import { readOwned_src_file_contract_types } from "../types/contract";
import { comparePath } from "../baseline/compare-path";
import { QUALITY_REPORT_SCHEMA, type QualityReport, type QualityReportFile } from "../types/report";

export function buildQualityReport(rows: QualityReportFile[], exitCode: number) {
	const failed = rows.filter(
		(r) => readOwned_src_file_contract_types(r, "status") === "fail"
	).length;

	const violations = rows.reduce(
		(sum, r) => sum + readOwned_src_file_contract_types(r, "violations"),
		0
	);

	return {
		schema: QUALITY_REPORT_SCHEMA,
		tool: "stepdown-rule",
		exitCode,
		ok: exitCode === 0,
		files: [...rows].sort((a, b) =>
			comparePath(
				readOwned_src_file_contract_types(a, "path"),
				readOwned_src_file_contract_types(b, "path")
			)
		),
		totals: { files: rows.length, violations, failed }
	} satisfies QualityReport;
}

export function printQualityReport(report: QualityReport) {
	console.log(JSON.stringify(report));
}
