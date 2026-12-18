import { type } from "arktype";

export const CliErrorSchema = type({
	code: "'CONFIG_ERROR' | 'NO_FILES' | 'USAGE' | 'INTERNAL_ERROR'",
	message: "string",
	hint: "string?"
});
