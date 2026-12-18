import type { CliErrorPayload } from "../errors";
import { FileService } from "../../../services/FileService";
import type { Config } from "../../../engine/types/config";
import { buildConfigFromCliSafe, type CliOptions } from "./config";
import { resolvePatterns } from "./patterns";

export type ConfigSafeResult = { config: Config } | { error: CliErrorPayload };

export type ResolvePatternsResult = { files: string[] } | { error: CliErrorPayload };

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
	const built: ConfigSafeResult = await buildConfigFromCliSafe(options);

	if ("error" in built) {
		return { ok: false, errors: [built.error] } satisfies { ok: false; errors: CliErrorPayload[] };
	}

	const fileService = new FileService({ ignore: built.config.ignore });

	const resolved: ResolvePatternsResult = await resolvePatterns(fileService, patterns);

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

export function readOwned_src_cli_io_runners<T extends object, K extends keyof T>(
	value: T,
	key: K
) {
	return value[key];
}
