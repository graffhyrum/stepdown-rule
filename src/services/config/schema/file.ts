import { type } from "arktype";

export const FileConfigSchema = type({
	ignore: ["string[]", "=", () => []]
});

export type FileConfig = typeof FileConfigSchema.infer;

export const FileConfigJsonSchema = FileConfigSchema.toJsonSchema();
