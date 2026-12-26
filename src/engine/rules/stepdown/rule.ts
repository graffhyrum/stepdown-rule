import { readOwned_src_services_types } from "../../../services/types";
import { readOwned_src_engine_types } from "../../types/access";
import { readOwned_src_engine_rules_shared_rule_context } from "../shared/rule-context";
import type { RuleContext } from "../shared/rule-context";
import type { ExecutionObserver } from "../../../services/instrumentation";
import { reorderTopLevelOnly } from "./top-level-reorder";
import { findStepdownViolations } from "./violation-detector";

export const stepdownRule = {
	id: "stepdown",
	analyze(ctx: RuleContext, observer?: ExecutionObserver) {
		return findStepdownViolations(ctx, observer);
	},
	fix(ctx: RuleContext) {
		const parsedFile = readOwned_src_engine_rules_shared_rule_context(ctx, "parsedFile");

		if (findStepdownViolations(ctx).length === 0) {
			return readOwned_src_services_types(parsedFile, "content");
		}

		assertNoModuleScopeConstCallee(ctx);

		return reorderTopLevelOnly(
			readOwned_src_services_types(parsedFile, "sourceFile"),
			readOwned_src_engine_rules_shared_rule_context(ctx, "dependencyGraph")
		);
	}
};

function assertNoModuleScopeConstCallee(ctx: RuleContext) {
	const functions = readOwned_src_engine_rules_shared_rule_context(ctx, "functions");
	const calls = readOwned_src_engine_rules_shared_rule_context(ctx, "moduleScopeCalls");

	for (const { calledFunction, callSite } of calls) {
		const callee = functions.find((f) => readOwned_src_engine_types(f, "name") === calledFunction);

		if (!callee || readOwned_src_engine_types(callee, "kind") === "declaration") continue;

		const declaredAt = readOwned_src_engine_types(
			readOwned_src_engine_types(callee, "position"),
			"line"
		);

		throw new Error(
			`Cannot fix module-scope call to ${calledFunction} at line ${readOwned_src_engine_types(callSite, "line")}: ${calledFunction} is a const/let arrow or function expression declared at line ${declaredAt} and would be initialized after the call`
		);
	}
}
