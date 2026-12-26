import { resolve } from "node:path";
import { sha256Buffer, sha256File } from "../../mutate/files";
import { RUNS_DIR } from "../../mutate/paths";
import { readOwned_src_doctor_types } from "../types";
import type { DoctorOptions } from "../types";
import { readActions } from "../run-store";
import { directoryExists, runIdFromArg } from "./inspect";

export async function runUndo(options: DoctorOptions) {
	const runId = await runIdFromArg(readOwned_src_doctor_types(options, "undo") ?? "latest");

	const runDir = resolve(RUNS_DIR, runId);

	if (!(await directoryExists(runDir))) {
		console.error(`run not found: ${runId}`);

		return 66;
	}

	const dryRun = readOwned_src_doctor_types(options, "dryRun");

	const refused = await restoreUndoActions(runDir, dryRun);

	if (refused > 0) return 4;

	console.log(dryRun ? `dry-run: nothing restored for run ${runId}` : `undone run ${runId}`);

	return 0;
}

export async function restoreUndoActions(runDir: string, dryRun: boolean | undefined) {
	const actions = (await readActions(runDir)).reverse();

	let refused = 0;

	for (const action of actions) {
		refused += await restoreOneAction(runDir, action, dryRun);
	}

	return refused;
}

async function restoreOneAction(
	runDir: string,
	action: Record<string, unknown>,
	dryRun: boolean | undefined
) {
	const target = String(action.path);

	const backupRel = target.startsWith(process.cwd())
		? target.slice(process.cwd().length + 1)
		: target;

	const backupPath = resolve(runDir, "backups", backupRel);

	if (!(await Bun.file(backupPath).exists())) return 0;

	const current = (await Bun.file(target).exists())
		? await sha256File(target)
		: sha256Buffer(Buffer.from(""));

	if (current === action.beforeHash) return 0;

	if (current !== action.afterHash) {
		console.error(`refused: ${target} changed after the fix; left as is`);

		return 1;
	}

	if (dryRun) {
		console.log(`would restore ${target}`);

		return 0;
	}

	const { copyFileSync } = await import("node:fs");

	copyFileSync(backupPath, target);

	return 0;
}
