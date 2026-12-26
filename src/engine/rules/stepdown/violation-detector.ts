import { readOwned_src_engine_rules_shared_rule_context } from "../shared/rule-context";
import { readOwned_src_engine_types } from "../../types/access";
import { detectCircularDependencies as detectCycles } from "../../graph/algorithms";
import { withSpan, type ExecutionObserver } from "../../../services/instrumentation";
import type { CallSiteInfo, RuleContext } from "../shared/rule-context";
import type { CallSite, FunctionInfo } from "../../types/functions";
import type { StepdownViolation } from "../../types/violations";

export function findStepdownViolations(ctx: RuleContext, observer?: ExecutionObserver) {
	const functions = readOwned_src_engine_rules_shared_rule_context(ctx, "functions");
	const callGraph = readOwned_src_engine_rules_shared_rule_context(ctx, "callGraph");
	const moduleScopeCalls = readOwned_src_engine_rules_shared_rule_context(ctx, "moduleScopeCalls");

	const violations = [
		...findViolations(functions, callGraph),
		...findModuleScopeViolations(functions, moduleScopeCalls)
	];

	const circular = withSpan(observer, { name: "detect_circular_dependencies" }, () =>
		detectCircularDependencies(functions, callGraph)
	);

	return filterOutCircularViolations(violations, circular);
}

function findViolations(functions: FunctionInfo[], callGraph: Map<string, CallSiteInfo[]>) {
	const violations: StepdownViolation[] = [];

	const topLevelFunctions = functions.filter(
		(f) => readOwned_src_engine_types(f, "parentFunction") === null
	);

	for (const func of topLevelFunctions) {
		const violationsForFunction = findViolationsForFunction(func, functions, callGraph);

		violations.push(...violationsForFunction);
	}

	return violations;
}

function findModuleScopeViolations(functions: FunctionInfo[], moduleScopeCalls: CallSiteInfo[]) {
	const violations: StepdownViolation[] = [];

	for (const { calledFunction, callSite } of moduleScopeCalls) {
		const depFunc = functions.find((f) => readOwned_src_engine_types(f, "name") === calledFunction);

		if (depFunc === undefined || depFunc === null) continue;

		if (readOwned_src_engine_types(depFunc, "parentFunction") !== null) continue;

		if (
			readOwned_src_engine_types(readOwned_src_engine_types(depFunc, "position"), "line") <
			readOwned_src_engine_types(callSite, "line")
		) {
			violations.push({
				kind: "stepdown",
				function: makeModuleCaller(callSite),
				dependency: depFunc,
				message: `<module> calls ${calledFunction} which appears above it`,
				callSite
			});
		}
	}

	return violations;
}

function makeModuleCaller(callSite: CallSite) {
	return {
		name: "<module>",
		kind: "module",
		position: {
			line: readOwned_src_engine_types(callSite, "line"),
			column: readOwned_src_engine_types(callSite, "column"),
			start: 0,
			end: 0
		},
		isExported: false,
		parentFunction: null
	} satisfies FunctionInfo;
}

function findViolationsForFunction(
	func: FunctionInfo,
	functions: FunctionInfo[],
	callGraph: Map<string, CallSiteInfo[]>
) {
	const violations: StepdownViolation[] = [];
	const callSites = callGraph.get(readOwned_src_engine_types(func, "name")) || [];

	for (const { calledFunction, callSite } of callSites) {
		if (calledFunction === readOwned_src_engine_types(func, "name")) {
			continue;
		}

		const depFunc = functions.find((f) => readOwned_src_engine_types(f, "name") === calledFunction);

		if (depFunc === undefined || depFunc === null) continue;

		if (readOwned_src_engine_types(depFunc, "parentFunction") !== null) continue;

		if (
			readOwned_src_engine_types(readOwned_src_engine_types(depFunc, "position"), "line") <
			readOwned_src_engine_types(readOwned_src_engine_types(func, "position"), "line")
		) {
			violations.push({
				kind: "stepdown",
				function: func,
				dependency: depFunc,
				message: `Stepdown violation: ${readOwned_src_engine_types(func, "name")} calls ${calledFunction} which appears above it`,
				callSite
			});
		}
	}

	return violations;
}

function detectCircularDependencies(
	functions: FunctionInfo[],
	callGraph: Map<string, CallSiteInfo[]>
) {
	const names = new Set(functions.map((f) => readOwned_src_engine_types(f, "name")));

	return detectCycles(callGraph, names);
}

function filterOutCircularViolations(
	violations: StepdownViolation[],
	circularDependencies: string[][]
) {
	const cyclePairs = buildCyclePairs(circularDependencies);

	return violations.filter(
		(v) =>
			!cyclePairs.has(
				pairKey(
					readOwned_src_engine_types(readOwned_src_engine_types(v, "function"), "name"),
					readOwned_src_engine_types(readOwned_src_engine_types(v, "dependency"), "name")
				)
			)
	);
}

function buildCyclePairs(cycles: string[][]) {
	const pairs = new Set<string>();

	for (const cycle of cycles) {
		for (let i = 0; i < cycle.length - 1; i++) {
			const a = cycle[i];
			const b = cycle[i + 1];

			if (a && b) {
				pairs.add(pairKey(a, b));

				pairs.add(pairKey(b, a));
			}
		}
	}

	return pairs;
}

function pairKey(a: string, b: string) {
	return `${a}\0${b}`;
}
