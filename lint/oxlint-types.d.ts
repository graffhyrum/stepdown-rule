import type { RuleTester } from "oxlint/plugins-dev";

type TesterRule = Parameters<typeof RuleTester.prototype.run>[1];

type CreateRule = Extract<TesterRule, { create: (context: never) => unknown }>;

export type Rule = TesterRule;

export type RuleContext = Parameters<CreateRule["create"]>[0];

export type RuleMap = Readonly<Record<string, Rule>>;

export interface Plugin {
	readonly meta: { readonly name: string; readonly version: string };

	readonly rules: RuleMap;
}
