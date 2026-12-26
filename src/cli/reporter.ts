import type { CliErrorPayload } from "./io/errors";
import { createAgentsReporter, createHumanReporter, createJsonReporter } from "./io/reporters";
import type { AnalysisResult } from "../engine/types/violations";
import type { FixResult } from "../engine/types/fixes";
import type { AnalyzeReportOptions, FixReportOptions } from "./io/reporters";

type CliFormat = "human" | "json" | "agents";

/** Stdout adapters for human, json, and agents formats. Returns suggested exit code. */
export interface Reporter {
	readonly format: CliFormat;
	reportAnalyze(results: AnalysisResult[], options?: AnalyzeReportOptions): number;
	reportFix(results: FixResult[], options?: FixReportOptions): number;
	/** Machine formats emit stdout on early failure; human no-ops (errors already on stderr). */
	reportEarlyFailure(
		kind: "analyze" | "fix",
		errors: CliErrorPayload[],
		options?: AnalyzeReportOptions & FixReportOptions
	): number;
}

export function createReporter(format: CliFormat) {
	switch (format) {
		case "human":
			return createHumanReporter();
		case "json":
			return createJsonReporter();
		case "agents":
			return createAgentsReporter();
		default:
			return assertNeverFormat(format);
	}
}

function assertNeverFormat(format: never): never {
	throw new Error(`Unknown report format: ${String(format)}`);
}

export function resolveFormat(options: { json?: boolean; format?: string }) {
	if (options.format === "human" || options.format === "json" || options.format === "agents") {
		return options.format;
	}

	if (options.json) return "json";

	return "human";
}

export { createHumanReporter };

export function readOwned_src_cli_reporter<T extends object, K extends keyof T>(value: T, key: K) {
	return value[key];
}
