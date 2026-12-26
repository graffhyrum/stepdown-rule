import type { ExecutionObserver } from "../../services/instrumentation";
import type { FileServiceOptions, IFileService } from "../../services/types";

export type ContractInvocation = {
	command: "analyze" | "fix";
	patterns: string[];
	options: ContractRunOptions;
};

export type ContractRunnerDependencies = {
	createFileService?: (options: FileServiceOptions) => IFileService;
	observer?: ExecutionObserver;
};

export type ContractRunOptions = {
	ignore?: string[];
	json?: boolean;
	/** User-supplied --format only (not agents envelope injection). */
	format?: string;
	/** Agents subcommand output (envelope); not checked against --report json. */
	agentsEnvelope?: boolean;
	config?: string;
	rules?: string;
	verbose?: boolean;
	dryRun?: boolean;
	includeGraph?: boolean;
	includeContent?: boolean;
	files?: string[];
	filesFrom?: string;
	renamesFrom?: string;
	report?: string;
	baseline?: string;
	updateBaseline?: boolean;
	seed?: boolean;
};

export function readOwned_src_file_contract_types<T extends object, K extends keyof T>(
	value: T,
	key: K
) {
	return value[key];
}
