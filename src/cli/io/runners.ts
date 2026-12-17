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
export async function prepareFix(patterns: string[], options: CliOptions) {
	return prepareAnalyze(patterns, options);
}

/**
 * Shared preflight for analyze commands: build config, resolve files.
 */
export async function prepareAnalyze(patterns: string[], options: CliOptions) {
	const built = await buildConfigFromCliSafe(options);

	if ("error" in built) {
		return { ok: false, errors: [built.error] } satisfies { ok: false; errors: CliErrorPayload[] };
	}

	const fileService = new FileService({ ignore: built.config.ignore });

	const resolved = await resolvePatterns(fileService, patterns);

	if ("error" in resolved) {
		return { ok: false, errors: [resolved.error] } satisfies {
			ok: false;
			errors: CliErrorPayload[];
		};
	}

	return { ok: true, config: built.config, fileService, files: resolved.files } satisfies {
		ok: true;
		config: Config;
		fileService: FileService;
		files: string[];
	};
}

type ConfigSafeResult = { config: Config } | { error: CliErrorPayload };

export async function buildConfigFromCliSafe(options: CliOptions) {
	try {
		const config = await buildConfigFromCli(options);

		const result: ConfigSafeResult = { config };

		return result;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);

		const result: ConfigSafeResult = {
			error: {
				code: "CONFIG_ERROR",
				message,
				hint: "Fix .stepdownrc.json or pass --config with a valid JSON file."
			}
		};

		return result;
	}
}

export async function buildConfigFromCli(options: CliOptions & { format?: string }) {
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
		enabledRuleIds
	};
}

type ResolvePatternsResult = { files: string[] } | { error: CliErrorPayload };

export async function resolvePatterns(fileService: IFileService, patterns: string[]) {
	const files = await fileService.resolveFiles(patterns);

	if (files.length === 0) {
		const result: ResolvePatternsResult = {
			error: {
				code: "NO_FILES",
				message: `No files matched: ${patterns.join(", ")}`,
				hint: "Quote globs for the shell, e.g. 'src/**/*.ts'. Check --ignore patterns."
			}
		};

		return result;
	}

	const result: ResolvePatternsResult = { files };

	return result;
}

export async function runAnalyze(
	patterns: string[],
	config: Config,
	fileService?: IFileService,
	resolvedFiles?: string[]
) {
	const service = fileService ?? new FileService({ ignore: config.ignore });

	const { analysisResults } = await Pipeline.run({
		patterns,
		config,
		fileService: service,
		mode: "analyze",
		resolvedFiles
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

export function readOwned_src_cli_io_runners<T extends object, K extends keyof T>(
	value: T,
	key: K
) {
	return value[key];
}
