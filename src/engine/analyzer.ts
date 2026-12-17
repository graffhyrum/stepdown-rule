import { readOwned_src_engine_types } from "./types";
import { readOwned_src_engine_rules_shared_rule_context } from "./rules/shared/rule-context";
import { readOwned_src_services_types } from "../services/types";
import { buildCallGraph, callGraphToDependencyMap } from "./graph/ast-graph-builder";
import { extractFunctions } from "./graph/function-extraction";
import { detectCircularDependencies as detectCycles } from "./graph/algorithms";

import type { CallSiteInfo, RuleContext, Violation } from "./rules/shared/rule-context";
import type { ParsedFile } from "../services/types";

import type {
	AnalysisResult,
	FunctionInfo,
	NestedFunctionViolation,
	StepdownViolation,
} from "./types";

export { findStepdownViolations } from "./rules/stepdown/violation-detector";

export function analyzeWithRules(
	parsedFile: ParsedFile,
	enabledRules: {
		analyze(ctx: RuleContext): Violation[];
	}[],
): AnalysisResult {
	const ctx = buildRuleContext(parsedFile);
	const allViolations: Violation[] = [];

	for (const rule of enabledRules) {
		allViolations.push(...rule.analyze(ctx));
	}

	return violationsToAnalysisResult(ctx, allViolations);
}

function violationsToAnalysisResult(ctx: RuleContext, violations: Violation[]): AnalysisResult {
	const stepdownViolations = violations.filter(isStepdownViolation);

	const nestedFunctionViolations = violations.filter(
		(v): v is NestedFunctionViolation => readOwned_src_engine_types(v, "kind") === "nested",
	);

	const circularDependencies = detectCircularDependencies(
		readOwned_src_engine_rules_shared_rule_context(ctx, "functions"),
		readOwned_src_engine_rules_shared_rule_context(ctx, "callGraph"),
	);

	return {
		file: readOwned_src_services_types(
			readOwned_src_engine_rules_shared_rule_context(ctx, "parsedFile"),
			"filePath",
		),
		violations: stepdownViolations,
		nestedFunctionViolations,
		circularDependencies,
		totalFunctions: readOwned_src_engine_rules_shared_rule_context(ctx, "functions").length,
		dependencyGraph: readOwned_src_engine_rules_shared_rule_context(ctx, "dependencyGraph"),
	};
}

function detectCircularDependencies(
	functions: FunctionInfo[],
	callGraph: Map<string, CallSiteInfo[]>,
): string[][] {
	const names = new Set(functions.map((f) => readOwned_src_engine_types(f, "name")));

	return detectCycles(callGraph, names);
}

export function buildRuleContext(parsedFile: ParsedFile): RuleContext {
	const { sourceFile } = parsedFile;
	const functions = extractFunctions(sourceFile);
	const moduleScopeCalls: CallSiteInfo[] = [];

	const callGraph = buildCallGraph(
		new Set(functions.map((f) => readOwned_src_engine_types(f, "name"))),
		sourceFile,
		moduleScopeCalls,
	);

	const dependencyGraph = callGraphToDependencyMap(callGraph);

	return {
		parsedFile,
		functions,
		callGraph,
		dependencyGraph,
		moduleScopeCalls,
	};
}

function isStepdownViolation(v: Violation): v is StepdownViolation {
	return readOwned_src_engine_types(v, "kind") === "stepdown";
}
