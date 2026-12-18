import { resolve } from "node:path";
import { detectAll } from "../detectors";
import { gcRuns, readOwned_src_doctor_fixers } from "../fixers";
import { RUNS_DIR } from "../mutate/paths";
import { printJson } from "../support/mode-io/format";
import { directoryExists, runIdFromArg } from "../support/mode-io/inspect";
import { restoreUndoActions } from "../support/mode-io/undo";
import { withDoctorLock } from "../support/doctor-lock";
import { readOwned_src_doctor_types } from "../types";
import type { DoctorOptions, Finding } from "../types";

export async function runHealth(options: DoctorOptions) {
	const findings = await detectAll({
		cwd: process.cwd(),
		patterns: ["src/**/*.ts"],
		quick: true,
		online: readOwned_src_doctor_types(options, "online")
	});

	const unhealthy = findings.some(isBlockingSeverity);

	console.log(unhealthy ? `unhealthy: ${findings.length} findings` : "healthy");

	return unhealthy ? 1 : 0;
}

function isBlockingSeverity(finding: Finding) {
	const severity = readOwned_src_doctor_types(finding, "severity");

	return severity === "high" || severity === "critical";
}

export async function runGc(options: DoctorOptions) {
	const gcBefore = readOwned_src_doctor_types(options, "gcBefore");
	const gcYes = readOwned_src_doctor_types(options, "gcYes");

	if (!gcBefore || !gcYes) {
		console.error("gc requires --before <date> and --yes");

		return 64;
	}

	return withDoctorLock(async () => {
		const dryRun = readOwned_src_doctor_types(options, "dryRun");
		const res = gcRuns(gcBefore, gcYes, dryRun);

		if (readOwned_src_doctor_fixers(res, "refused")) {
			console.error("gc refused: missing or invalid args");

			return 64;
		}

		const removed = readOwned_src_doctor_fixers(res, "removed");

		printJson(dryRun ? { wouldRemove: removed } : { removed });

		return 0;
	});
}

export async function runUndo(options: DoctorOptions) {
	const runId = await runIdFromArg(readOwned_src_doctor_types(options, "undo") ?? "latest");

	const runDir = resolve(RUNS_DIR, runId);

	if (!directoryExists(runDir)) {
		console.error(`run not found: ${runId}`);

		return 66;
	}

	const dryRun = readOwned_src_doctor_types(options, "dryRun");

	const refused = await restoreUndoActions(runDir, dryRun);

	if (refused > 0) return 4;

	console.log(dryRun ? `dry-run: nothing restored for run ${runId}` : `undone run ${runId}`);

	return 0;
}
