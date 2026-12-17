import { readOwned_src_engine_rules_shared_rule_context } from "./rules/shared/rule-context";
import type { ViolationRule } from "./rules/shared/rule-context";

export interface RuleRegistry {
	register(rule: ViolationRule): void;
	getEnabled(ids?: string[]): ViolationRule[];
	list(): ViolationRule[];
	clear(): void;
}

const defaultRegistry = createRegistry();

export function createRegistry() {
	const rules: ViolationRule[] = [];

	return {
		register(rule: ViolationRule) {
			rules.push(rule);
		},
		getEnabled(ids?: string[]) {
			if (ids === undefined) {
				return [...rules];
			}

			const set = new Set(ids);

			return rules.filter((r) => set.has(readOwned_src_engine_rules_shared_rule_context(r, "id")));
		},
		list() {
			return [...rules];
		},
		clear() {
			rules.length = 0;
		}
	};
}

export function register(rule: ViolationRule) {
	defaultRegistry.register(rule);
}

export function getEnabled(ids?: string[]) {
	return defaultRegistry.getEnabled(ids);
}

export function list() {
	return defaultRegistry.list();
}

/** Empty the process-local default registry. Tests should call this for isolation. */
export function clear() {
	defaultRegistry.clear();
}
