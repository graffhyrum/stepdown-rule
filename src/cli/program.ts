import { Command } from "commander";
import packageJson from "../../package.json" with { type: "json" };

import { registerAgentsCommand } from "./agents";
import { handleUnexpectedError } from "./handlers";
import { createReporter, resolveFormat } from "../engine/rules/shared/reporter";
import {
	baselineOption,
	reportOption,
	seedOption,
	updateBaselineOption
} from "../file-contract/contract-options/report";
import {
	filesFromOption,
	makeFilesOption,
	renamesFromOption
} from "../file-contract/contract-options/files";
import { runContractCommand } from "../file-contract/contract-runner";
import { runDoctor } from "../doctor/handler";
import type { DoctorOptions } from "../doctor/types";
import { dryRunOption } from "./dry-run";
import { configOption, rulesOption } from "./options/config";
import { formatOption, jsonOption, verboseOption } from "./options/output";
import { ignoreOption, patternsArgument } from "./options/scan";

export function createProgram() {
	const program = new Command();

	program
		.name("stepdown-rule")
		.description(
			"TypeScript AST analyzer that enforces the stepdown rule for function organization"
		)
		.version(packageJson.version);

	const analyzeCommand = new Command();

	analyzeCommand
		.name("analyze")
		.description(
			"Analyze files for stepdown rule violations; exits with code 1 when violations are found (default command)"
		)
		.addArgument(patternsArgument)
		.addOption(ignoreOption)
		.addOption(configOption)
		.addOption(jsonOption)
		.addOption(formatOption)
		.addOption(verboseOption)
		.addOption(rulesOption)
		.addOption(makeFilesOption().default([]))
		.addOption(filesFromOption)
		.addOption(renamesFromOption)
		.addOption(reportOption)
		.addOption(baselineOption)
		.addOption(updateBaselineOption)
		.addOption(seedOption)
		.action(async (patterns: string[], options) => {
			try {
				await runContractCommand({
					command: "analyze",
					patterns,
					options
				});
			} catch (error) {
				handleUnexpectedError(error, createReporter(resolveFormat(options)));
			}
		});

	const fixCommand = new Command();

	fixCommand
		.name("fix")
		.description(
			"Reorder functions in-place to satisfy stepdown/nested rules; rewrites only files that have violations"
		)
		.addArgument(patternsArgument)
		.addOption(ignoreOption)
		.addOption(configOption)
		.addOption(jsonOption)
		.addOption(formatOption)
		.addOption(rulesOption)
		.addOption(dryRunOption)
		.addOption(makeFilesOption().default([]))
		.addOption(filesFromOption)
		.addOption(renamesFromOption)
		.addOption(reportOption)
		.addOption(baselineOption)
		.addOption(updateBaselineOption)
		.addOption(seedOption)
		.action(async (patterns: string[], options) => {
			try {
				await runContractCommand({
					command: "fix",
					patterns,
					options
				});
			} catch (error) {
				handleUnexpectedError(error, createReporter(resolveFormat(options)));
			}
		});

	const doctorCommand = new Command();

	doctorCommand
		.name("doctor")
		.description("Diagnose and (with --fix) repair stepdown-rule installation/state")
		.argument("[args...]", "doctor subcommand and its argument")
		.option("--fix", "Apply fixes with backups", false)
		.option("--dry-run", "Print plan without executing", false)
		.option("--json", "Emit JSON", false)
		.option("--robot", "Emit robot JSON", false)
		.option("--explain <id>", "Expand one finding")
		.option("--undo <run>", "Undo a run")
		.option("--capabilities", "Print capabilities JSON", false)
		.option("--health", "One-line liveness", false)
		.option("--robot-docs", "Print agent handbook", false)
		.option("--ls", "List runs", false)
		.option("--gc", "Garbage collect runs", false)
		.option("--before <date>", "GC cutoff date")
		.option("--yes", "GC confirm", false)
		.option("--robot-triage", "Mega-command", false)
		.option("--quick", "Cheap detectors only", false)
		.option("--online", "Enable network probes", false)
		.option("--only <subs>", "Scope detectors (comma)")
		.option("--since <run>", "Diff against run")
		.action(async (args: string[] | undefined, options) => {
			const code = await runDoctor(doctorRunOptions(args, options));

			process.exitCode = code;
		});

	program.addCommand(analyzeCommand, { isDefault: true });

	program.addCommand(fixCommand);

	program.addCommand(doctorCommand);

	registerAgentsCommand(program);

	return program;
}

type DoctorArgOptions = {
	only?: string;
	capabilities?: boolean;
	health?: boolean;
	robotDocs?: boolean;
	ls?: boolean;
	gc?: boolean;
	undo?: string;
	explain?: string;
	robotTriage?: boolean;
	fix?: boolean;
	dryRun?: boolean;
	json?: boolean;
	robot?: boolean;
	since?: string;
	online?: boolean;
	quick?: boolean;
	before?: string;
	yes?: boolean;
};

function doctorRunOptions(args: string[] | undefined, options: DoctorArgOptions) {
	const mode = doctorMode(args, options);

	const only = options.only
		? String(options.only)
				.split(",")
				.map((s: string) => s.trim())
		: undefined;

	const a0 = args && args[0] ? args[0].toLowerCase() : "";
	const a1 = args && args[1] ? args[1] : undefined;

	if (a0 === "undo" && !options.undo) options.undo = a1 ?? "latest";

	if (a0 === "explain" && !options.explain) options.explain = a1;

	if (a0 === "gc" && !options.before && a1) options.before = a1;

	return {
		mode,
		fix: Boolean(options.fix),
		dryRun: Boolean(options.dryRun),
		json: Boolean(options.json),
		robot: Boolean(options.robot),
		explain: options.explain,
		undo: options.undo,
		only,
		since: options.since,
		online: Boolean(options.online),
		quick: Boolean(options.quick),
		gcBefore: options.before,
		gcYes: Boolean(options.yes)
	} satisfies DoctorOptions;
}

function doctorMode(args: string[] | undefined, options: DoctorArgOptions) {
	const a0 = args && args[0] ? args[0].toLowerCase() : "";

	if (a0 === "capabilities" || options.capabilities) return "capabilities";

	if (a0 === "health" || options.health) return "health";

	if (a0 === "robot-docs" || options.robotDocs) return "robot-docs";

	if (a0 === "ls" || options.ls) return "ls";

	if (a0 === "gc" || options.gc) return "gc";

	if (a0 === "undo" || options.undo) return "undo";

	if (a0 === "explain" || options.explain) return "explain";

	if (a0 === "robot-triage" || options.robotTriage) return "robot-triage";

	return "diagnose";
}
