import type { Plugin } from "./oxlint-types.d.ts";
import { nestedRule } from "./rules/nested.ts";
import { stepdownRule } from "./rules/stepdown.ts";

const plugin = {
	meta: { name: "stepdown-rule", version: "1.1.0" },
	rules: { stepdown: stepdownRule, nested: nestedRule }
} satisfies Plugin;

export default plugin;
