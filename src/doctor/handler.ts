import { readOwned_src_doctor_types } from "./types";
import type { DoctorOptions } from "./types";
import { runCapabilities, runLs, runRobotDocs } from "./modes/informational";
import { runDiagnose } from "./modes/diagnose";
import { runGc, runHealth, runUndo } from "./modes/maintenance";

export async function runDoctor(options: DoctorOptions) {
	if (readOwned_src_doctor_types(options, "mode") === "health") return runHealth(options);

	if (readOwned_src_doctor_types(options, "mode") === "capabilities") return runCapabilities();

	if (readOwned_src_doctor_types(options, "mode") === "robot-docs") return runRobotDocs();

	if (readOwned_src_doctor_types(options, "mode") === "ls") return runLs();

	if (readOwned_src_doctor_types(options, "mode") === "gc") return runGc(options);

	if (readOwned_src_doctor_types(options, "mode") === "undo") return runUndo(options);

	return runDiagnose(options);
}
