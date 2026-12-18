import { loadConfig } from "../../../services/config/loader";
import type { ConfigSafeResult } from "./prepare";

export interface CliOptions {
	ignore?: string[];
	json?: boolean;
	config?: string;
	rules?: string;
}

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
