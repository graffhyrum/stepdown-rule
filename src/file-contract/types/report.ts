export const QUALITY_REPORT_SCHEMA = "ts-quality/quality-report/v1" as const;

export type QualityReportFile = {
	path: string;
	violations: number;
	baseline: number;
	status: "ok" | "fail";
};

export type QualityReport = {
	schema: typeof QUALITY_REPORT_SCHEMA;
	tool: "stepdown-rule";
	exitCode: number;
	ok: boolean;
	files: QualityReportFile[];
	totals: { files: number; violations: number; failed: number };
};
