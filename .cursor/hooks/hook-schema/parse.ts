import type { Type } from "arktype";

/** Parse untrusted payload at the hook I/O boundary. */
export function parseHookPayload<t>(schema: Type<t>, value: unknown) {
	return schema.assert(value);
}
