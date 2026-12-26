import "../src/engine/rules/shared/register-default-rules";
import { createProgram } from "../src/cli/program";
import { install } from "./install";
import { flushProfile } from "./profile-sink";

if (process.env.STEPDOWN_PROFILE !== "1") {
	throw new Error("Set STEPDOWN_PROFILE=1 to run the profiling entry point.");
}

try {
	await createProgram(install()).parseAsync(process.argv);
} finally {
	await flushProfile();
}
