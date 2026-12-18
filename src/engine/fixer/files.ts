import type { FixResult } from "../types/fixes";
import { runPipeline, type FixFilesParams } from "./pipeline";

/** @deprecated Use {@link FixFilesParams}. */
export type FixFilesOptions = Pick<FixFilesParams, "dryRun" | "resolvedFiles">;

/** Run Pipeline in fix mode; return fixResults only. */
export async function fixFiles(params: FixFilesParams) {
	const { fixResults } = await runPipeline(params);

	return fixResults satisfies FixResult[];
}

export function readOwned_src_engine_fixer<T extends object, K extends keyof T>(value: T, key: K) {
	return value[key];
}
