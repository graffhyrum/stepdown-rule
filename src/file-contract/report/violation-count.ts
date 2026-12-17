import { readOwned_src_engine_types } from "../../engine/types";
import type { AnalysisResult } from "../../engine/types";

export function buildViolationCountMap(results: AnalysisResult[]): Map<string, number> {
	const map = new Map<string, number>();

	for (const result of results) {
		map.set(readOwned_src_engine_types(result, "file"), violationCountForFile(result));
	}

	return map;
}

export function violationCountForFile(result: AnalysisResult): number {
	return (
		readOwned_src_engine_types(result, "violations").length +
		readOwned_src_engine_types(result, "nestedFunctionViolations").length +
		readOwned_src_engine_types(result, "circularDependencies").length
	);
}
