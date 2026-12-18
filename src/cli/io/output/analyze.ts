import { readOwned_src_engine_types } from "../../../engine/types/access";
import type { AnalysisResult } from "../../../engine/types/violations";

export function countAnalysisSummary(results: AnalysisResult[]) {
	let violations = 0;
	let circularDependencies = 0;

	for (const result of results) {
		violations +=
			readOwned_src_engine_types(result, "violations").length +
			readOwned_src_engine_types(result, "nestedFunctionViolations").length;

		circularDependencies += readOwned_src_engine_types(result, "circularDependencies").length;
	}

	return { files: results.length, violations, circularDependencies };
}
