import type { AstNode } from "../ast/nodes.ts";
import type { Rule, RuleContext } from "../oxlint-types.d.ts";
import { cyclePairs } from "../ast/cycles.ts";
import { enclosingFunctionName, topLevelFunctions } from "../ast/functions.ts";
import { isAstNode, isRanged } from "../ast/nodes.ts";
import { collectCalls } from "../ast/traversal.ts";

const MODULE_CALLER = "<module>";

interface StepdownFinding {
	readonly line: number;

	readonly node: AstNode & { range: [number, number] };

	readonly caller: string;

	readonly callee: string;
}

export const stepdownRule = {
	create(context) {
		return {
			"Program:exit"(program) {
				if (isAstNode(program)) checkStepdown(program, context);
			}
		};
	}
} satisfies Rule;

function checkStepdown(program: AstNode, context: RuleContext) {
	const funcs = topLevelFunctions(program);

	const byName = new Map(funcs.map((f) => [f.name, f]));

	const knownNames = new Set(byName.keys());

	const calls = collectCalls(program);

	const edges = new Map<string, Set<string>>(funcs.map((f) => [f.name, new Set<string>()]));

	const findings: StepdownFinding[] = [];

	for (const call of calls) {
		const target = byName.get(call.name);

		if (target === undefined || !isRanged(call.node)) continue;

		const caller = enclosingFunctionName(call.node, knownNames);

		if (caller !== null) {
			const outgoing = edges.get(caller);

			if (outgoing !== undefined) outgoing.add(call.name);

			const from = byName.get(caller);

			if (from !== undefined && caller !== call.name && target.line < from.line) {
				findings.push({ line: call.line, node: call.node, caller, callee: call.name });
			}
		} else if (target.line < call.line) {
			findings.push({ line: call.line, node: call.node, caller: MODULE_CALLER, callee: call.name });
		}
	}

	const cycles = cyclePairs(edges);

	for (const finding of findings) {
		if (cycles.has(`${finding.caller}\0${finding.callee}`)) continue;

		context.report({
			node: finding.node,
			message: `Stepdown violation: ${finding.caller} calls ${finding.callee} which appears above it`
		});
	}
}
