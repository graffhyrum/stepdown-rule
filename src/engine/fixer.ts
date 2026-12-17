import { Pipeline, type PipelineResult } from "./pipeline";
import type { RuleRegistry } from "./registry";
import { FileService } from "../services/FileService";
import type { IFileService } from "../services/types";
import type { Config, FixResult } from "./types";

export type { PipelineResult };

export { fixFileWithRules } from "./rules/shared/rule-fix";

export interface FixFilesParams {
	patterns: string[];
	config: Config;
	fileService?: IFileService;
	registry?: RuleRegistry;
	dryRun?: boolean;
	resolvedFiles?: string[];
}

/** @deprecated Use {@link FixFilesParams}. */
export type FixFilesOptions = Pick<FixFilesParams, "dryRun" | "resolvedFiles">;

/** Run Pipeline in fix mode; return fixResults only. */
export async function fixFiles(params: FixFilesParams): Promise<FixResult[]> {
	const { fixResults } = await runPipeline(params);

	return fixResults;
}

/** Run Pipeline in fix mode. */
export async function runPipeline(params: FixFilesParams): Promise<PipelineResult> {
	const service = params.fileService ?? new FileService({ ignore: params.config.ignore });

	return Pipeline.run({
		patterns: params.patterns,
		config: params.config,
		fileService: service,
		registry: params.registry,
		mode: "fix",
		resolvedFiles: params.resolvedFiles,
		dryRun: params.dryRun,
	});
}

export { reorderTopLevelOnly } from "./rules/stepdown/top-level-reorder";

export function readOwned_src_engine_fixer<T extends object, K extends keyof T>(
	value: T,
	key: K,
): T[K] {
	return value[key];
}
