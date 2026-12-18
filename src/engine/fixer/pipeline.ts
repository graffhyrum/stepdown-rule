import { FileService } from "../../services/FileService";
import type { IFileService } from "../../services/types";
import type { Config } from "../types/config";
import type { RuleRegistry } from "../registry";
import { Pipeline, type PipelineResult } from "../pipeline";

export type { PipelineResult };

export interface FixFilesParams {
	patterns: string[];
	config: Config;
	fileService?: IFileService;
	registry?: RuleRegistry;
	dryRun?: boolean;
	resolvedFiles?: string[];
}

/** Run Pipeline in fix mode. */
export async function runPipeline(params: FixFilesParams) {
	const service = params.fileService ?? new FileService({ ignore: params.config.ignore });

	return Pipeline.run({
		patterns: params.patterns,
		config: params.config,
		fileService: service,
		registry: params.registry,
		mode: "fix",
		resolvedFiles: params.resolvedFiles,
		dryRun: params.dryRun
	});
}
