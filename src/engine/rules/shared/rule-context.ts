import type { ParsedFile } from "../../../services/types";
import type { CallSite, FunctionInfo } from "../../types/functions";
import type { NestedFunctionViolation, StepdownViolation } from "../../types/violations";
import type { ExecutionObserver } from "../../../services/instrumentation";

export type Violation = StepdownViolation | NestedFunctionViolation;

export interface CallSiteInfo {
	calledFunction: string;
	callSite: CallSite;
}

export interface RuleContext {
	parsedFile: ParsedFile;
	functions: FunctionInfo[];
	callGraph: Map<string, CallSiteInfo[]>;
	dependencyGraph: Map<string, string[]>;
	moduleScopeCalls: CallSiteInfo[];
}

export interface ViolationRule {
	id: string;
	analyze(ctx: RuleContext, observer?: ExecutionObserver): Violation[];
	fix(ctx: RuleContext): string;
}

export function readOwned_src_engine_rules_shared_rule_context<T extends object, K extends keyof T>(
	value: T,
	key: K
) {
	return value[key];
}
