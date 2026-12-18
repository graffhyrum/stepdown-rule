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
