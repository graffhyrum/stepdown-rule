import { readOwned_src_services_types } from "../../../services/types";
import { readOwned_src_engine_rules_shared_rule_context } from "../shared/rule-context";
import { applyNestedOnly } from "./block-transform";
import { findNestedViolations } from "./violation-detector";
import type { RuleContext, Violation, ViolationRule } from "../shared/rule-context";

/**
 * Nested function-before-logic rule.
 * Analyze via nested-violation-detector; transform via nested-block-transform.
 */
export const nestedRule: ViolationRule = {
	id: "nested",
	analyze(ctx: RuleContext): Violation[] {
		return findNestedViolations(ctx);
	},
	fix(ctx: RuleContext): string {
		if (findNestedViolations(ctx).length === 0) {
			return readOwned_src_services_types(
				readOwned_src_engine_rules_shared_rule_context(ctx, "parsedFile"),
				"content",
			);
		}

		return applyNestedOnly(
			readOwned_src_services_types(
				readOwned_src_engine_rules_shared_rule_context(ctx, "parsedFile"),
				"sourceFile",
			),
		);
	},
};
