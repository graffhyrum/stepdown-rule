import type { CliErrorPayload } from "../../../cli/io/errors";
import { createAgentsReporter, createHumanReporter, createJsonReporter } from "./reporter-human";
import type { AnalysisResult, FixResult } from "../../types";
import type { AnalyzeReportOptions, FixReportOptions } from "./reporter-human";
export type CliFormat = "human" | "json" | "agents";
export type { AnalyzeReportOptions, FixReportOptions };
/** Stdout adapters for human, json, and agents formats. Returns suggested exit code. */
export interface Reporter {
	readonly format: CliFormat;
	reportAnalyze(results: AnalysisResult[], options?: AnalyzeReportOptions): number;
	reportFix(results: FixResult[], options?: FixReportOptions): number;
	/** Machine formats emit stdout on early failure; human no-ops (errors already on stderr). */
	reportEarlyFailure(
		kind: "analyze" | "fix",
		errors: CliErrorPayload[],
		options?: AnalyzeReportOptions & FixReportOptions,
	): number;
}
export function createReporter(format: CliFormat): Reporter {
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
export function resolveFormat(options: { json?: boolean; format?: string }): CliFormat {
	if (options.format === "human" || options.format === "json" || options.format === "agents") {
		return options.format;
	}
	if (options.json) return "json";
	return "human";
}
export { createHumanReporter };

export function readOwned_src_engine_rules_shared_reporter<T extends object, K extends keyof T>(
	value: T,
	key: K,
): T[K] {
	return value[key];
}
