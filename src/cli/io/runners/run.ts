import { readOwned_src_engine_fixer } from "../../../engine/fixer/files";
import type { FixFilesParams } from "../../../engine/fixer/pipeline";
import type { Config } from "../../../engine/types/config";
import type { AnalysisResult } from "../../../engine/types/violations";
import type { FixResult } from "../../../engine/types/fixes";
import { Pipeline } from "../../../engine/pipeline";
import { FileService } from "../../../services/FileService";
import type { IFileService } from "../../../services/types";
import type { ExecutionObserver } from "../../../services/instrumentation";

export async function runAnalyze(
	patterns: string[],
	config: Config,
	fileService?: IFileService,
	resolvedFiles?: string[],
	observer?: ExecutionObserver
) {
	const service = fileService ?? new FileService({ ignore: config.ignore });

	const { analysisResults } = await Pipeline.run({
		patterns,
		config,
		fileService: service,
		mode: "analyze",
		resolvedFiles,
		observer
	});

	return analysisResults satisfies AnalysisResult[];
}

export async function runFix(
	patterns: string[],
	config: Config,
	fileService?: IFileService,
	fixOptions: Pick<FixFilesParams, "dryRun" | "resolvedFiles"> = {}
) {
	const service = fileService ?? new FileService({ ignore: config.ignore });

	const { fixResults } = await Pipeline.run({
		patterns,
		config,
		fileService: service,
		mode: "fix",
		resolvedFiles: readOwned_src_engine_fixer(fixOptions, "resolvedFiles"),
		dryRun: readOwned_src_engine_fixer(fixOptions, "dryRun")
	});

	return fixResults satisfies FixResult[];
}
