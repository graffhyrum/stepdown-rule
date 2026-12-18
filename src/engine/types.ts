export interface FunctionInfo {
	name: string;
	kind: "declaration" | "arrow-function" | "function-expression" | "module";
	position: {
		line: number;
		column: number;
		start: number;
		end: number;
	};
	isExported: boolean;
	/** Name of the parent function if this is a nested function, null for top-level functions */
	parentFunction: string | null;
}

export interface CallSite {
	line: number;
	column: number;
}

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

export interface FixChanges {
	functionsReordered: number;
	statementsMoved: number;
}

export interface FixResult {
	file: string;
	fixed: boolean;
	originalContent: string;
	fixedContent: string;
	changes: FixChanges;
	errors: string[];
}

// WARNING: Config schemas are re-exported from the config module for backward compatibility.
export type { Config, FileConfig } from "../services/config/schema";

export {
	ConfigJsonSchema,
	ConfigSchema,
	FileConfigJsonSchema,
	FileConfigSchema
} from "../services/config/schema";

export function readOwned_src_engine_types<T extends object, K extends keyof T>(value: T, key: K) {
	return value[key];
}
