import { readOwned_src_services_types } from "../../../services/types";
import { readOwned_src_engine_rules_shared_rule_context } from "../shared/rule-context";
import type { RuleContext, Violation } from "../shared/rule-context";
import { reorderTopLevelOnly } from "./top-level-reorder";
import { findStepdownViolations } from "./violation-detector";

export const stepdownRule = {
	id: "stepdown",
	analyze(ctx: RuleContext): Violation[] {
		return findStepdownViolations(ctx);
	},
	fix(ctx: RuleContext): string {
		if (findStepdownViolations(ctx).length === 0) {
			return readOwned_src_services_types(
				readOwned_src_engine_rules_shared_rule_context(ctx, "parsedFile"),
				"content",
			);
		}
		return reorderTopLevelOnly(
			readOwned_src_services_types(
				readOwned_src_engine_rules_shared_rule_context(ctx, "parsedFile"),
				"sourceFile",
			),
			readOwned_src_engine_rules_shared_rule_context(ctx, "dependencyGraph"),
		);
	},
};
