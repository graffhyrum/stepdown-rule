import { emitCliError } from "./io/errors";
import { ExitInternal } from "../engine/rules/shared/exit-codes";
import { createReporter, readOwned_src_cli_reporter, type Reporter } from "./reporter";

export function handleUnexpectedError(
	error: unknown,
	reporter: Reporter = createReporter("human")
) {
	const message = error instanceof Error ? error.message : String(error);

	const payload = {
		code: "INTERNAL_ERROR" as const,
		message,
		hint: "Report this issue with the command and file patterns used."
	};

	emitCliError(payload);

	process.exitCode = reporter.reportEarlyFailure("analyze", [payload], {
		command: agentsCommand(reporter, "analyze")
	});

	if (process.exitCode === undefined) {
		process.exitCode = ExitInternal;
	}
}

function agentsCommand(reporter: Reporter, kind: "analyze" | "fix") {
	return readOwned_src_cli_reporter(reporter, "format") === "agents" ? `agents/${kind}` : kind;
}
