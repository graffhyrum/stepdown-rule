import type { RenamePair } from "../types/baseline";
import { readOwned_src_file_contract_types } from "../types/contract";
import { buildConfigFromCliSafe } from "../../cli/io/runners/config";
import { readOwned_src_cli_io_runners } from "../../cli/io/runners/prepare";
import {
	buildFileSelection,
	type FileSelection,
	readOwned_src_file_contract_scan_selection,
	type TargetingInputs
} from "../scan/selection";
import {
	type CliErrorPayload,
	emitCliError,
	readOwned_src_cli_io_errors
} from "../../cli/io/errors";
import { ExitUsage } from "../../engine/rules/shared/exit-codes";
import { createReporter, type Reporter, resolveFormat } from "../../cli/reporter";
import { FileService } from "../../services/FileService";
import type { Config } from "../../engine/types/config";
import { DEFAULT_BASELINE_PATH } from "../baseline/io";
import type {
	ContractInvocation,
	ContractRunOptions,
	ContractRunnerDependencies
} from "../contract-runner";
import { handleFatal } from "./contract-usage";
import { normalizeBaselineKey } from "../scan/path-key";
import { readPathLines, readRenamePairs } from "../scan/read-inputs";
import type { IFileService } from "../../services/types";
import type { ExecutionObserver } from "../../services/instrumentation";

export type PreparedContract = {
	command: "analyze" | "fix";
	options: ContractRunOptions;
	reportJson: boolean;
	reporter: Reporter;
	agentsCommand: string;
	config: Config;
	baselinePath: string;
	selection: FileSelection;
	renamePairs: RenamePair[];
	fileService: IFileService;
	observer?: ExecutionObserver;
};

export async function prepareContractRun(
	invocation: ContractInvocation,
	dependencies: ContractRunnerDependencies = {}
) {
	const { command, patterns, options } = invocation;
	const reportJson = readOwned_src_file_contract_types(options, "report") === "json";

	const reporter = createReporter(
		readOwned_src_file_contract_types(options, "agentsEnvelope") ? "agents" : resolveFormat(options)
	);

	const agentsCommand =
		readOwned_src_file_contract_types(options, "agentsEnvelope") ||
		readOwned_src_file_contract_types(options, "format") === "agents"
			? `agents/${command}`
			: command;

	const configOptions = readOwned_src_file_contract_types(options, "agentsEnvelope")
		? { ...options, format: "agents" }
		: options;

	const built = await buildConfigFromCliSafe(configOptions);

	if ("error" in built) {
		emitCliError(readOwned_src_cli_io_runners(built, "error"));

		process.exitCode = reportJson
			? ExitUsage
			: reporter.reportEarlyFailure(command, [readOwned_src_cli_io_runners(built, "error")], {
					command: agentsCommand
				});

		return undefined;
	}

	const fileServiceOptions = { ignore: readOwned_src_cli_io_runners(built, "config").ignore };

	const fileService = dependencies.createFileService
		? dependencies.createFileService(fileServiceOptions)
		: new FileService(fileServiceOptions);

	const loaded = await loadContractInputs(patterns, options, reportJson, fileService);

	if (!loaded) return undefined;

	if (readOwned_src_file_contract_scan_selection(loaded.selection, "legacyExpandedEmpty")) {
		reportNoFiles(patterns, reportJson, command, reporter, agentsCommand);

		return undefined;
	}

	return {
		command,
		options,
		reportJson,
		reporter,
		agentsCommand,
		config: readOwned_src_cli_io_runners(built, "config"),
		baselinePath: readOwned_src_file_contract_types(options, "baseline") ?? DEFAULT_BASELINE_PATH,
		selection: loaded.selection,
		renamePairs: loaded.renamePairs,
		fileService,
		observer: dependencies.observer
	};
}

async function loadContractInputs(
	patterns: string[],
	options: ContractRunOptions,
	reportJson: boolean,
	fileService: IFileService
) {
	const literalPaths = await readLiteralPaths(options, reportJson);

	const filesFromEmpty = await readFilesFrom(options, literalPaths, reportJson);

	const targeting: TargetingInputs = {
		filesFlags: readOwned_src_file_contract_types(options, "files") ?? [],
		filesFromPresent: Boolean(readOwned_src_file_contract_types(options, "filesFrom")),
		filesFromEmpty,
		legacyPatternsPresent: patterns.length > 0,
		legacyPatterns: patterns
	};

	const renamePairs = await readRenames(options, reportJson);

	let selection: FileSelection;

	try {
		selection = await buildFileSelection(targeting, literalPaths, fileService);
	} catch (error) {
		handleFatal(error, reportJson);
	}

	return { selection, renamePairs };
}

async function readLiteralPaths(options: ContractRunOptions, reportJson: boolean) {
	const literalPaths: string[] = [];

	for (const file of readOwned_src_file_contract_types(options, "files") ?? []) {
		try {
			literalPaths.push(normalizeBaselineKey(file));
		} catch (error) {
			handleFatal(error, reportJson);
		}
	}

	return literalPaths;
}

async function readFilesFrom(
	options: ContractRunOptions,
	literalPaths: string[],
	reportJson: boolean
) {
	const filesFrom = readOwned_src_file_contract_types(options, "filesFrom");

	if (!filesFrom) return false;

	try {
		const fromFile = await readPathLines(filesFrom, "--files-from");

		literalPaths.push(...fromFile);

		return fromFile.length === 0;
	} catch (error) {
		handleFatal(error, reportJson);
	}
}

async function readRenames(options: ContractRunOptions, reportJson: boolean) {
	const renamesFrom = readOwned_src_file_contract_types(options, "renamesFrom");

	if (!renamesFrom) return [];

	try {
		return await readRenamePairs(renamesFrom, "--renames-from");
	} catch (error) {
		handleFatal(error, reportJson);
	}
}

function reportNoFiles(
	patterns: string[],
	reportJson: boolean,
	command: "analyze" | "fix",
	reporter: Reporter,
	agentsCommand: string
) {
	const noFiles: CliErrorPayload = {
		code: "NO_FILES",
		message: `No files matched: ${patterns.join(", ")}`,
		hint: "Quote globs for the shell, e.g. 'src/**/*.ts'. Check --ignore patterns."
	};

	if (reportJson) {
		console.error(readOwned_src_cli_io_errors(noFiles, "message"));

		process.exitCode = ExitUsage;

		return;
	}

	emitCliError(noFiles);

	process.exitCode = reporter.reportEarlyFailure(command, [noFiles], { command: agentsCommand });
}

export function readOwned_src_file_contract_run_contract_prepare<
	T extends object,
	K extends keyof T
>(value: T, key: K) {
	return value[key];
}
