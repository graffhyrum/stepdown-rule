import { type } from "arktype";

export const ConfigSchema = type({
	ignore: ["string[]", "=", () => []],
	json: ["boolean", "=", false],
	enabledRuleIds: "string[]?"
});

export type Config = typeof ConfigSchema.infer;

export const ConfigJsonSchema = ConfigSchema.toJsonSchema();
