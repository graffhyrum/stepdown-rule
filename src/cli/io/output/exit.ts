import {
	ExitConfig,
	ExitInternal,
	ExitNoFiles,
	ExitUsage
} from "../../../engine/rules/shared/exit-codes";
import type { CliErrorPayload } from "../errors";
import { readOwned_src_cli_io_errors } from "../errors";

export function exitCodeFromErrors(errors: CliErrorPayload[]) {
	if (errors.some((e) => readOwned_src_cli_io_errors(e, "code") === "CONFIG_ERROR"))
		return ExitConfig;

	if (errors.some((e) => readOwned_src_cli_io_errors(e, "code") === "NO_FILES")) return ExitNoFiles;

	if (errors.some((e) => readOwned_src_cli_io_errors(e, "code") === "USAGE")) return ExitUsage;

	return ExitInternal;
}
