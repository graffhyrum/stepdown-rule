import type { DoctorOptions, Finding } from "./types";
import { readOwned_src_doctor_types } from "./types";
import { gcRuns, readOwned_src_doctor_fixers } from "./fixers";
import { resolve } from "node:path";
import { buildCapabilities } from "./support/capabilities";
import { detectAll } from "./detectors";
import { robotDocs } from "./support/docs";
import { acquireLock, ensureDir, readOwned_src_doctor_mutate, RUNS_DIR } from "./mutate";
import { listRuns, readActions } from "./support/run-store";
import {
	directoryExists,
	exitCodeAt,
	printJson,
	restoreUndoActions,
	runIdFromArg,
} from "./support/mode-io";
import { diagnose, detectContextFor, needsFixLock } from "./support/mode-diagnose";

const LOCK_PATH = resolve(".doctor", "doctor.lock");

interface RunRow {
	runId: string;
	actionCount: number;
	exitCode: number;
}

export async function runHealth(options: DoctorOptions): Promise<number> {
	const findings = await detectAll({
		cwd: process.cwd(),
		patterns: ["src/**/*.ts"],
		quick: true,
		online: readOwned_src_doctor_types(options, "online"),
	});

	const unhealthy = findings.some(isBlockingSeverity);

	console.log(unhealthy ? `unhealthy: ${findings.length} findings` : "healthy");

	return unhealthy ? 1 : 0;
}

function isBlockingSeverity(finding: Finding): boolean {
	const severity = readOwned_src_doctor_types(finding, "severity");

	return severity === "high" || severity === "critical";
}

export function runCapabilities(): number {
	printJson(buildCapabilities());

	return 0;
}

export function runRobotDocs(): number {
	process.stdout.write(robotDocs());

	return 0;
}

export async function runLs(): Promise<number> {
	const runs = await listRuns();

	const rows = await Promise.all(runs.map(describeRun));

	printJson(rows);

	return 0;
}

async function describeRun(runId: string): Promise<RunRow> {
	const dir = resolve(RUNS_DIR, runId);
	const actions = await readActions(dir);

	return { runId, actionCount: actions.length, exitCode: await exitCodeAt(dir) };
}

export async function runGc(options: DoctorOptions): Promise<number> {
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

export async function runUndo(options: DoctorOptions): Promise<number> {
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

export async function runDiagnose(options: DoctorOptions): Promise<number> {
	const detectCtx = detectContextFor(options);

	if (!needsFixLock(options)) return diagnose(options, detectCtx);

	return withDoctorLock(() => diagnose(options, detectCtx));
}

async function withDoctorLock(work: () => Promise<number>): Promise<number> {
	ensureDir(resolve(process.cwd(), ".doctor"));

	const lock = await acquireLock(LOCK_PATH);

	if (!lock) {
		console.error("concurrency lost: another doctor --fix is running");

		return 5;
	}

	try {
		return await work();
	} finally {
		await readOwned_src_doctor_mutate(lock, "release")();
	}
}
