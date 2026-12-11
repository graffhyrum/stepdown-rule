export const QUALITY_REPORT_SCHEMA = "ts-quality/quality-report/v1" as const;
export const BASELINE_VERSION = 1 as const;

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

export type BaselineDocument = {
	version: typeof BASELINE_VERSION;
	files: Record<string, number>;
};

export type RenamePair = { from: string; to: string };

export type ContractInvocation = {
	command: "analyze" | "fix";
	patterns: string[];
	options: ContractRunOptions;
};

export type ContractRunOptions = {
	ignore?: string[];
	json?: boolean;
	/** User-supplied --format only (not agents envelope injection). */
	format?: string;
	/** Agents subcommand output (envelope); not checked against --report json. */
	agentsEnvelope?: boolean;
	config?: string;
	rules?: string;
	verbose?: boolean;
	dryRun?: boolean;
	includeGraph?: boolean;
	includeContent?: boolean;
	files?: string[];
	filesFrom?: string;
	renamesFrom?: string;
	report?: string;
	baseline?: string;
	updateBaseline?: boolean;
	seed?: boolean;
};

export function readOwned_src_file_contract_types<T extends object, K extends keyof T>(
	value: T,
	key: K,
): T[K] {
	return value[key];
}
