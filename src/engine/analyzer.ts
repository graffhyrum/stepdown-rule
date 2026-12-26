import { readOwned_src_engine_types } from "./types/access";
import { readOwned_src_engine_rules_shared_rule_context } from "./rules/shared/rule-context";
import { readOwned_src_services_types } from "../services/types";
import { withSpan, type ExecutionObserver } from "../services/instrumentation";
import { buildCallGraph, callGraphToDependencyMap } from "./graph/ast/call-graph";
import { extractFunctions } from "./graph/function-extraction";
import { detectCircularDependencies as detectCycles } from "./graph/algorithms";

import type {
	CallSiteInfo,
	RuleContext,
	Violation,
	ViolationRule
} from "./rules/shared/rule-context";
import type { ParsedFile } from "../services/types";

import type {
	AnalysisResult,
	NestedFunctionViolation,
	StepdownViolation
} from "./types/violations";
import type { FunctionInfo } from "./types/functions";

export { findStepdownViolations } from "./rules/stepdown/violation-detector";

export function analyzeWithRules(
	parsedFile: ParsedFile,
	enabledRules: ViolationRule[],
	observer?: ExecutionObserver
) {
	const ctx = buildRuleContext(parsedFile, observer);
	const allViolations: Violation[] = [];

	for (const rule of enabledRules) {
		allViolations.push(
			...withSpan(observer, { name: "rule.analyze", variant: rule.id }, () =>
				rule.analyze(ctx, observer)
			)
		);
	}

	return violationsToAnalysisResult(ctx, allViolations, observer);
}

function violationsToAnalysisResult(
	ctx: RuleContext,
	violations: Violation[],
	observer?: ExecutionObserver
) {
	const stepdownViolations = violations.filter(isStepdownViolation);

	const nestedFunctionViolations = violations.filter(isNestedFunctionViolation);

	const circularDependencies = detectCircularDependencies(
		readOwned_src_engine_rules_shared_rule_context(ctx, "functions"),
		readOwned_src_engine_rules_shared_rule_context(ctx, "callGraph"),
		observer
	);

	return {
		file: readOwned_src_services_types(
			readOwned_src_engine_rules_shared_rule_context(ctx, "parsedFile"),
			"filePath"
		),
		violations: stepdownViolations,
		nestedFunctionViolations,
		circularDependencies,
		totalFunctions: readOwned_src_engine_rules_shared_rule_context(ctx, "functions").length,
		dependencyGraph: readOwned_src_engine_rules_shared_rule_context(ctx, "dependencyGraph")
	} satisfies AnalysisResult;
}

function detectCircularDependencies(
	functions: FunctionInfo[],
	callGraph: Map<string, CallSiteInfo[]>,
	observer?: ExecutionObserver
) {
	return withSpan(observer, { name: "detect_circular_dependencies" }, () => {
		const names = new Set(functions.map((f) => readOwned_src_engine_types(f, "name")));

		return detectCycles(callGraph, names);
	});
}

export function buildRuleContext(parsedFile: ParsedFile, observer?: ExecutionObserver) {
	return withSpan(observer, { name: "build_rule_context" }, () => {
		const { sourceFile } = parsedFile;
		const functions = extractFunctions(sourceFile);
		const moduleScopeCalls: CallSiteInfo[] = [];

		const callGraph = buildCallGraph(
			new Set(functions.map((f) => readOwned_src_engine_types(f, "name"))),
			sourceFile,
			moduleScopeCalls
		);

		const dependencyGraph = callGraphToDependencyMap(callGraph);

		return {
			parsedFile,
			functions,
			callGraph,
			dependencyGraph,
			moduleScopeCalls
		};
	});
}

function isStepdownViolation(v: Violation): v is StepdownViolation {
	return readOwned_src_engine_types(v, "kind") === "stepdown";
}

function isNestedFunctionViolation(v: Violation): v is NestedFunctionViolation {
	return readOwned_src_engine_types(v, "kind") === "nested";
}
