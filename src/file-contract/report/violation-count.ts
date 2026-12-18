import { readOwned_src_engine_types } from "../../engine/types/access";
import type { AnalysisResult } from "../../engine/types/violations";

export function buildViolationCountMap(results: AnalysisResult[]) {
	const map = new Map<string, number>();

	for (const result of results) {
		map.set(readOwned_src_engine_types(result, "file"), violationCountForFile(result));
	}

	return map;
}

export function violationCountForFile(result: AnalysisResult) {
	return (
		readOwned_src_engine_types(result, "violations").length +
		readOwned_src_engine_types(result, "nestedFunctionViolations").length +
		readOwned_src_engine_types(result, "circularDependencies").length
	);
}
