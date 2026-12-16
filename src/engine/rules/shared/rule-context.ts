import type { ParsedFile } from "../../../services/types";
import type {
	CallSite,
	FunctionInfo,
	NestedFunctionViolation,
	StepdownViolation,
} from "../../types";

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
	analyze(ctx: RuleContext): Violation[];
	fix(ctx: RuleContext): string;
}

export function readOwned_src_engine_rules_shared_rule_context<T extends object, K extends keyof T>(
	value: T,
	key: K,
): T[K] {
	return value[key];
}
