import { readOwned_src_doctor_types } from "./support/types";
import type { DoctorOptions } from "./support/types";
import { runHealth } from "./detectors";
import { runGc } from "./fixers";
import { runCapabilities } from "./support/capabilities";
import { runRobotDocs } from "./support/docs";
import { runLs } from "./support/mode-io/inspect";
import { runUndo } from "./support/mode-io/undo";
import { runDiagnose } from "./support/mode-diagnose";

export async function runDoctor(options: DoctorOptions) {
	if (readOwned_src_doctor_types(options, "mode") === "health") return runHealth(options);

	if (readOwned_src_doctor_types(options, "mode") === "capabilities") return runCapabilities();

	if (readOwned_src_doctor_types(options, "mode") === "robot-docs") return runRobotDocs();

	if (readOwned_src_doctor_types(options, "mode") === "ls") return runLs();

	if (readOwned_src_doctor_types(options, "mode") === "gc") return runGc(options);

	if (readOwned_src_doctor_types(options, "mode") === "undo") return runUndo(options);

	return runDiagnose(options);
}
