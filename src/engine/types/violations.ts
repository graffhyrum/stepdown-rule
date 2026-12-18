import type { CallSite, FunctionInfo } from "./functions";

export interface StepdownViolation {
	kind: "stepdown";
	function: FunctionInfo;
	dependency: FunctionInfo;
	message: string;
	callSite: CallSite;
}

export interface NestedFunctionViolation {
	kind: "nested";
	parent: FunctionInfo;
	nested: FunctionInfo;
	message: string;
}

export interface AnalysisResult {
	file: string;
	violations: StepdownViolation[];
	nestedFunctionViolations: NestedFunctionViolation[];
	circularDependencies: string[][];
	totalFunctions: number;
	/** Top-level function -> callees (for fixer to use same view as analyzer) */
	dependencyGraph: Map<string, string[]>;
}
