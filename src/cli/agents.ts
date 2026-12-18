import { readOwned_src_engine_rules_shared_rule_context } from "../engine/rules/shared/rule-context";
import { Argument, Command, Option } from "commander";
import { emitCliError, type CliErrorPayload } from "./io/errors";
import { exitCodeFromErrors } from "./io/output/exit";
import { ruleDescription } from "./io/output/text";
import { dryRunOption } from "./dry-run";
import { configOption, rulesOption } from "./options/config";
import { ignoreOption, patternsArgument } from "./options/scan";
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
import {
	AgentsAnalyzeEnvelopeJsonSchema,
	AgentsFixEnvelopeJsonSchema
} from "../services/config/schema/envelopes";
import { FileConfigJsonSchema } from "../services/config/schema/file";
import { ExitUsage } from "../engine/rules/shared/exit-codes";
import { list as listRules } from "../engine/registry";
import { createReporter } from "../engine/rules/shared/reporter";

const schemaTargetArgument = new Argument(
	"<target>",
	"Schema target: config | analyze-output | fix-output | rules"
);

const agentsReporter = createReporter("agents");

export function registerAgentsCommand(program: Command) {
	const agents = new Command("agents");

	agents.description("Agent-optimized commands: stable JSON envelope on stdout");

	const analyzeCmd = new Command("analyze");

	analyzeCmd
		.description("Analyze files; stdout is a single JSON envelope")
		.addArgument(patternsArgument)
		.addOption(ignoreOption)
		.addOption(configOption)
		.addOption(rulesOption)
		.addOption(makeFilesOption().default([]))
		.addOption(filesFromOption)
		.addOption(renamesFromOption)
		.addOption(reportOption)
		.addOption(baselineOption)
		.addOption(updateBaselineOption)
		.addOption(seedOption)
		.addOption(
			new Option("--include-graph", "Include dependencyGraph in each file result").default(false)
		)
		.action(async (patterns: string[], options) => {
			try {
				await runContractCommand({
					command: "analyze",
					patterns,
					options: { ...options, agentsEnvelope: true }
				});
			} catch (error) {
				handleAgentsFailure("agents/analyze", error);
			}
		});

	const fixCmd = new Command("fix");

	fixCmd
		.description("Fix violations; stdout is a single JSON envelope")
		.addArgument(patternsArgument)
		.addOption(ignoreOption)
		.addOption(configOption)
		.addOption(rulesOption)
		.addOption(dryRunOption)
		.addOption(makeFilesOption().default([]))
		.addOption(filesFromOption)
		.addOption(renamesFromOption)
		.addOption(reportOption)
		.addOption(baselineOption)
		.addOption(updateBaselineOption)
		.addOption(seedOption)
		.addOption(
			new Option(
				"--include-content",
				"Include originalContent and fixedContent in results"
			).default(false)
		)
		.action(async (patterns: string[], options) => {
			try {
				await runContractCommand({
					command: "fix",
					patterns,
					options: { ...options, agentsEnvelope: true }
				});
			} catch (error) {
				handleAgentsFailure("agents/fix", error);
			}
		});

	const schemaCmd = new Command("schema");

	schemaCmd
		.description("Emit JSON Schema or rule catalog to stdout")
		.addArgument(schemaTargetArgument)
		.action((target: string) => {
			try {
				runAgentsSchema(target);
			} catch (error) {
				handleAgentsFailure("agents/schema", error);
			}
		});

	agents.addCommand(analyzeCmd);

	agents.addCommand(fixCmd);

	agents.addCommand(schemaCmd);

	program.addCommand(agents);
}

function handleAgentsFailure(command: string, error: unknown) {
	const payload = internalErrorPayload(error);

	emitCliError(payload);

	if (command === "agents/analyze") {
		process.exitCode = agentsReporter.reportEarlyFailure("analyze", [payload], { command });

		return;
	}

	if (command === "agents/fix") {
		process.exitCode = agentsReporter.reportEarlyFailure("fix", [payload], { command });

		return;
	}

	process.exitCode = exitCodeFromErrors([payload]);
}

function internalErrorPayload(error: unknown) {
	return {
		code: "INTERNAL_ERROR",
		message: error instanceof Error ? error.message : String(error),
		hint: "Report this issue with the command and file patterns used."
	} satisfies CliErrorPayload;
}

function runAgentsSchema(target: string) {
	switch (target) {
		case "config":
			process.stdout.write(`${JSON.stringify(FileConfigJsonSchema)}\n`);

			return;
		case "analyze-output":
			process.stdout.write(`${JSON.stringify(AgentsAnalyzeEnvelopeJsonSchema)}\n`);

			return;
		case "fix-output":
			process.stdout.write(`${JSON.stringify(AgentsFixEnvelopeJsonSchema)}\n`);

			return;
		case "rules": {
			const rules = listRules().map((r) => ({
				id: readOwned_src_engine_rules_shared_rule_context(r, "id"),
				description: ruleDescription(readOwned_src_engine_rules_shared_rule_context(r, "id"))
			}));

			process.stdout.write(`${JSON.stringify(rules)}\n`);

			return;
		}
		default:
			emitCliError({
				code: "USAGE",
				message: `Unknown schema target: ${target}`,
				hint: "Use one of: config, analyze-output, fix-output, rules"
			});

			process.exitCode = ExitUsage;
	}
}
