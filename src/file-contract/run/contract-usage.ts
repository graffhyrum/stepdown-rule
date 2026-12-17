import {
	ExitConfig,
	ExitUsage,
	ExitViolationsOrFixErrors,
} from "../../engine/rules/shared/exit-codes";
import { UsageError } from "../scan/path-key";

export function failUsage(message: string): never {
	console.error(`stepdown-rule: ${message}`);

	process.exit(2);
}

export function handleFatal(error: unknown, reportJson: boolean): never {
	const message = error instanceof Error ? error.message : String(error);

	console.error(`stepdown-rule: ${message}`);

	let code = ExitViolationsOrFixErrors;

	if (error instanceof UsageError) code = ExitUsage;
	else if (reportJson) code = ExitUsage;
	else if (message.includes("config") || message.includes("Config")) code = ExitConfig;

	process.exit(code);
}
