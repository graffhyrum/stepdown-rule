import { readOwned_src_file_contract_types } from "../types";
import { ExitUsage } from "../../engine/rules/shared/exit-codes";
import type { ContractInvocation } from "../contract-runner";
import { failUsage } from "./contract-usage";

const subcommandNames = ["fix", "analyze", "agents"];

export function guardContractUsage(invocation: ContractInvocation): boolean {
	const { patterns, options } = invocation;
	const misplaced = patterns.find((pattern) => subcommandNames.includes(pattern));

	if (misplaced) {
		console.error(`Error: "${misplaced}" looks like a subcommand, not a file pattern.`);

		console.error(`Usage: stepdown-rule ${misplaced} <patterns...>`);

		process.exitCode = ExitUsage;

		return true;
	}

	if (
		readOwned_src_file_contract_types(options, "report") !== undefined &&
		readOwned_src_file_contract_types(options, "report") !== "json"
	) {
		failUsage(`unknown --report format: ${readOwned_src_file_contract_types(options, "report")}`);
	}

	const reportJson = readOwned_src_file_contract_types(options, "report") === "json";
	const legacyJson = Boolean(readOwned_src_file_contract_types(options, "json"));
	const userFormat = readOwned_src_file_contract_types(options, "format");
	const userLegacyFormat = userFormat === "json" || userFormat === "agents";

	if (reportJson && (legacyJson || userLegacyFormat)) {
		failUsage("cannot combine --report json with --json or --format");
	}

	if (seedTargetsFiles(options, patterns)) {
		failUsage("--seed requires a full scan with no file targeting");
	}

	if (
		readOwned_src_file_contract_types(options, "updateBaseline") &&
		readOwned_src_file_contract_types(options, "seed")
	) {
		failUsage("cannot combine --seed with --update-baseline");
	}

	if (
		readOwned_src_file_contract_types(options, "filesFrom") === "-" &&
		readOwned_src_file_contract_types(options, "renamesFrom") === "-"
	) {
		failUsage("cannot read --files-from and --renames-from from stdin at the same time");
	}

	return false;
}

function seedTargetsFiles(options: ContractInvocation["options"], patterns: string[]): boolean {
	return (
		Boolean(readOwned_src_file_contract_types(options, "seed")) &&
		((readOwned_src_file_contract_types(options, "files")?.length ?? 0) > 0 ||
			Boolean(readOwned_src_file_contract_types(options, "filesFrom")) ||
			patterns.length > 0)
	);
}
