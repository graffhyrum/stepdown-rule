import { readOwned_src_engine_fixer } from "../../engine/fixer";
import type { CliErrorPayload } from "./errors";
import { loadConfig } from "../../services/config/loader";
import type { FixFilesParams } from "../../engine/fixer";
import { Pipeline } from "../../engine/pipeline";
import { FileService } from "../../services/FileService";
import type { IFileService } from "../../services/types";
import type { AnalysisResult, Config, FixResult } from "../../engine/types";

export interface CliOptions {
	ignore?: string[];
	json?: boolean;
	config?: string;
	rules?: string;
}

/**
 * Shared preflight for fix commands: build config, resolve files.
 */
export async function prepareFix(
	patterns: string[],
	options: CliOptions,
): Promise<
	| { ok: true; config: Config; fileService: FileService; files: string[] }
	| { ok: false; errors: CliErrorPayload[] }
> {
	return prepareAnalyze(patterns, options);
}

/**
 * Shared preflight for analyze commands: build config, resolve files.
 */
export async function prepareAnalyze(
	patterns: string[],
	options: CliOptions,
): Promise<
	| { ok: true; config: Config; fileService: FileService; files: string[] }
	| { ok: false; errors: CliErrorPayload[] }
> {
	const built = await buildConfigFromCliSafe(options);

	if ("error" in built) {
		return { ok: false, errors: [built.error] };
	}

	const fileService = new FileService({ ignore: built.config.ignore });

	const resolved = await resolvePatterns(fileService, patterns);

	if ("error" in resolved) {
		return { ok: false, errors: [resolved.error] };
	}

	return { ok: true, config: built.config, fileService, files: resolved.files };
}

export async function buildConfigFromCliSafe(options: CliOptions): Promise<
	| {
			config: Config;
	  }
	| {
			error: CliErrorPayload;
	  }
> {
	try {
		const config = await buildConfigFromCli(options);

		return { config };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);

		return {
			error: {
				code: "CONFIG_ERROR",
				message,
				hint: "Fix .stepdownrc.json or pass --config with a valid JSON file.",
			},
		};
	}
}

export async function buildConfigFromCli(
	options: CliOptions & { format?: string },
): Promise<Config> {
	const fileConfig = await loadConfig(options.config);

	const enabledRuleIds = options.rules
		? options.rules
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean)
		: undefined;

	const json = options.json === true || options.format === "json" || options.format === "agents";

	return {
		ignore: options.ignore ?? fileConfig.ignore,
		json,
		enabledRuleIds,
	};
}

export async function resolvePatterns(
	fileService: IFileService,
	patterns: string[],
): Promise<
	| {
			files: string[];
	  }
	| {
			error: CliErrorPayload;
	  }
> {
	const files = await fileService.resolveFiles(patterns);

	if (files.length === 0) {
		return {
			error: {
				code: "NO_FILES",
				message: `No files matched: ${patterns.join(", ")}`,
				hint: "Quote globs for the shell, e.g. 'src/**/*.ts'. Check --ignore patterns.",
			},
		};
	}

	return { files };
}

export async function runAnalyze(
	patterns: string[],
	config: Config,
	fileService?: IFileService,
	resolvedFiles?: string[],
): Promise<AnalysisResult[]> {
	const service = fileService ?? new FileService({ ignore: config.ignore });

	const { analysisResults } = await Pipeline.run({
		patterns,
		config,
		fileService: service,
		mode: "analyze",
		resolvedFiles,
	});

	return analysisResults;
}

export async function runFix(
	patterns: string[],
	config: Config,
	fileService?: IFileService,
	fixOptions: Pick<FixFilesParams, "dryRun" | "resolvedFiles"> = {},
): Promise<FixResult[]> {
	const service = fileService ?? new FileService({ ignore: config.ignore });

	const { fixResults } = await Pipeline.run({
		patterns,
		config,
		fileService: service,
		mode: "fix",
		resolvedFiles: readOwned_src_engine_fixer(fixOptions, "resolvedFiles"),
		dryRun: readOwned_src_engine_fixer(fixOptions, "dryRun"),
	});

	return fixResults;
}

export function readOwned_src_cli_io_runners<T extends object, K extends keyof T>(
	value: T,
	key: K,
): T[K] {
	return value[key];
}
