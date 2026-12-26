import type { Command } from "commander";
import {
	baselineOption,
	reportOption,
	seedOption,
	updateBaselineOption
} from "../../file-contract/contract-options/report";
import {
	filesFromOption,
	makeFilesOption,
	renamesFromOption
} from "../../file-contract/contract-options/files";
import { configOption } from "./config";
import { ignoreOption, patternsArgument } from "./scan";

export function addSharedScanOptions(command: Command) {
	command.addArgument(patternsArgument).addOption(ignoreOption).addOption(configOption);
}

export function addContractTargetingOptions(command: Command) {
	command
		.addOption(makeFilesOption().default([]))
		.addOption(filesFromOption)
		.addOption(renamesFromOption)
		.addOption(reportOption)
		.addOption(baselineOption)
		.addOption(updateBaselineOption)
		.addOption(seedOption);
}
