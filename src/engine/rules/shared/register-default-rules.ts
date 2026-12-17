import { readOwned_src_engine_rules_shared_rule_context } from "./rule-context";
import { nestedRule } from "../nested/rule";
import { clear, getEnabled, list, register, type RuleRegistry } from "../../registry";
import { stepdownRule } from "../stepdown/rule";

registerDefaultRules();

/** Register stepdown + nested. Idempotent: skips ids already present. */
export function registerDefaultRules(registry?: RuleRegistry): void {
	const target: RuleRegistry = registry ?? { register, list, getEnabled, clear };

	const existing = new Set(
		target.list().map((r) => readOwned_src_engine_rules_shared_rule_context(r, "id")),
	);

	if (!existing.has(stepdownRule.id)) {
		target.register(stepdownRule);
	}

	if (!existing.has(readOwned_src_engine_rules_shared_rule_context(nestedRule, "id"))) {
		target.register(nestedRule);
	}
}
