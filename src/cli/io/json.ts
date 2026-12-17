import { readOwned_src_engine_types } from "../../engine/types";
import type { AnalysisResult } from "../../engine/types";

export type JsonAnalysisResult = Omit<AnalysisResult, "dependencyGraph"> & {
	dependencyGraph?: Record<string, string[]>;
};

export function sanitizeForJson(
	results: AnalysisResult[],
	includeGraph = true,
): JsonAnalysisResult[] {
	return results.map((r) => ({
		...r,
		dependencyGraph: includeGraph
			? dependencyGraphToRecord(readOwned_src_engine_types(r, "dependencyGraph"))
			: undefined,
		violations: readOwned_src_engine_types(r, "violations").map((v) => ({
			kind: readOwned_src_engine_types(v, "kind"),
			file: readOwned_src_engine_types(r, "file"),
			function: {
				...readOwned_src_engine_types(v, "function"),
				parentFunction: stripAnonymousScope(
					readOwned_src_engine_types(readOwned_src_engine_types(v, "function"), "parentFunction"),
				),
			},
			dependency: {
				...readOwned_src_engine_types(v, "dependency"),
				parentFunction: stripAnonymousScope(
					readOwned_src_engine_types(readOwned_src_engine_types(v, "dependency"), "parentFunction"),
				),
			},
			message: readOwned_src_engine_types(v, "message"),
			callSite: readOwned_src_engine_types(v, "callSite"),
		})),
		nestedFunctionViolations: readOwned_src_engine_types(r, "nestedFunctionViolations").map(
			(v) => ({
				kind: readOwned_src_engine_types(v, "kind"),
				file: readOwned_src_engine_types(r, "file"),
				parent: {
					...readOwned_src_engine_types(v, "parent"),
					parentFunction: stripAnonymousScope(
						readOwned_src_engine_types(readOwned_src_engine_types(v, "parent"), "parentFunction"),
					),
				},
				nested: {
					...readOwned_src_engine_types(v, "nested"),
					parentFunction: stripAnonymousScope(
						readOwned_src_engine_types(readOwned_src_engine_types(v, "nested"), "parentFunction"),
					),
				},
				message: readOwned_src_engine_types(v, "message"),
			}),
		),
	}));
}

function dependencyGraphToRecord(graph: Map<string, string[]>): Record<string, string[]> {
	return Object.fromEntries(graph.entries());
}

function stripAnonymousScope(parentFunction: string | null): string | null {
	if (parentFunction?.includes("<anonymous>")) return null;

	return parentFunction;
}
