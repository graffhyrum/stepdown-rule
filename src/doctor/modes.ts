import { readOwned_src_doctor_types } from "./types";
import { readOwned_src_doctor_fixers } from "./fixers";
import { readOwned_src_doctor_mutate } from "./mutate";
import { resolve } from "node:path";
import { buildCapabilities } from "./support/capabilities";
import { detectAll, type DetectContext } from "./detectors";
import { robotDocs } from "./support/docs";
import { applyFixes, gcRuns } from "./fixers";
import { acquireLock, ensureDir, RUNS_DIR } from "./mutate";
import { createRun as createRunStore, listRuns, readActions } from "./support/run-store";
import {
	directoryExists,
	exitCodeAt,
	printJson,
	restoreUndoActions,
	runIdFromArg,
	writeReport,
	computeRunIdSync,
} from "./support/mode-io";
import type { DoctorOptions, Finding, RunPaths } from "./types";

const LOCK_PATH = resolve(".doctor", "doctor.lock");

export async function runHealth(options: DoctorOptions): Promise<number> {
	const findings = await detectAll({
		cwd: process.cwd(),
		patterns: ["src/**/*.ts"],
		quick: true,
		online: readOwned_src_doctor_types(options, "online"),
	});
	const healthy =
		findings.filter(
			(f) =>
				readOwned_src_doctor_types(f, "severity") === "high" ||
				readOwned_src_doctor_types(f, "severity") === "critical",
		).length === 0;
	console.log(healthy ? "healthy" : `unhealthy: ${findings.length} findings`);
	return healthy ? 0 : 1;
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
	const out: Array<{ runId: string; actionCount: number; exitCode: number }> = [];
	for (const r of runs) {
		const dir = resolve(RUNS_DIR, r);
		const actions = await readActions(dir);
		out.push({ runId: r, actionCount: actions.length, exitCode: await exitCodeAt(dir) });
	}
	printJson(out);
	return 0;
}

export async function runGc(options: DoctorOptions): Promise<number> {
	const gcBefore = readOwned_src_doctor_types(options, "gcBefore");
	const gcYes = readOwned_src_doctor_types(options, "gcYes");
	if (!gcBefore || !gcYes) {
		console.error("gc requires --before <date> and --yes");
		return 64;
	}
	ensureDir(resolve(process.cwd(), ".doctor"));
	const gcLock = await acquireLock(LOCK_PATH);
	if (!gcLock) {
		console.error("concurrency lost: another doctor --fix is running");
		return 5;
	}
	try {
		const res = gcRuns(gcBefore, gcYes, readOwned_src_doctor_types(options, "dryRun"));
		if (readOwned_src_doctor_fixers(res, "refused")) {
			console.error("gc refused: missing or invalid args");
			return 64;
		}
		printJson(
			readOwned_src_doctor_types(options, "dryRun")
				? { wouldRemove: readOwned_src_doctor_fixers(res, "removed") }
				: { removed: readOwned_src_doctor_fixers(res, "removed") },
		);
		return 0;
	} finally {
		await readOwned_src_doctor_mutate(gcLock, "release")();
	}
}

export async function runUndo(options: DoctorOptions): Promise<number> {
	const runId = await runIdFromArg(readOwned_src_doctor_types(options, "undo") ?? "latest");
	const runDir = resolve(RUNS_DIR, runId);
	if (!directoryExists(runDir)) {
		console.error(`run not found: ${runId}`);
		return 66;
	}
	const refused = await restoreUndoActions(runDir, readOwned_src_doctor_types(options, "dryRun"));
	if (refused > 0) return 4;
	console.log(
		readOwned_src_doctor_types(options, "dryRun")
			? `dry-run: nothing restored for run ${runId}`
			: `undone run ${runId}`,
	);
	return 0;
}

export async function runDiagnose(options: DoctorOptions): Promise<number> {
	const patterns = ["src/**/*.ts"];
	const detectCtx = {
		cwd: process.cwd(),
		patterns,
		only: readOwned_src_doctor_types(options, "only"),
		quick: readOwned_src_doctor_types(options, "quick"),
		online: readOwned_src_doctor_types(options, "online"),
	};
	let lock: Awaited<ReturnType<typeof acquireLock>> = null;
	if (
		readOwned_src_doctor_types(options, "fix") &&
		!readOwned_src_doctor_types(options, "dryRun")
	) {
		ensureDir(resolve(process.cwd(), ".doctor"));
		lock = await acquireLock(LOCK_PATH);
		if (!lock) {
			console.error("concurrency lost: another doctor --fix is running");
			return 5;
		}
	}
	try {
		const findings = await detectAll(detectCtx);
		if (readOwned_src_doctor_types(options, "mode") === "explain")
			return explainFinding(findings, readOwned_src_doctor_types(options, "explain"));
		const runId = computeRunIdSync();
		const run = await createRunStore(runId);
		const ctx = {
			runId,
			runDir: readOwned_src_doctor_types(run, "runDir"),
			actionsPath: readOwned_src_doctor_types(run, "actionsPath"),
			backupsDir: readOwned_src_doctor_types(run, "backupsDir"),
			allowedRoots: [process.cwd()],
		};
		const settled = await settleFindings(options, findings, ctx, detectCtx);
		if (readOwned_src_doctor_types(options, "mode") === "robot-triage") {
			await emitTriage(findings, settled.exitCode, run, settled.outcomes);
			return settled.exitCode;
		}
		await writeReport(run, findings, settled.exitCode, settled.outcomes);
		emitHumanOrJson(options, runId, findings, settled.exitCode, settled.outcomes);
		return settled.exitCode;
	} finally {
		await (lock === undefined || lock === null
			? undefined
			: readOwned_src_doctor_mutate(lock, "release")());
	}
}

function explainFinding(findings: Finding[], explain: string | undefined): number {
	const found = findings.find((item) => readOwned_src_doctor_types(item, "id") === explain);
	if (!found) {
		console.error(`finding not found: ${explain}`);
		return 66;
	}
	printJson(found);
	return 0;
}

async function settleFindings(
	options: DoctorOptions,
	findings: Finding[],
	ctx: {
		runId: string;
		runDir: string;
		actionsPath: string;
		backupsDir: string;
		allowedRoots: string[];
	},
	detectCtx: DetectContext,
): Promise<{
	outcomes: Awaited<ReturnType<typeof applyFixes>>;
	exitCode: number;
}> {
	if (!readOwned_src_doctor_types(options, "fix")) {
		return { outcomes: [], exitCode: findings.length > 0 ? 1 : 0 };
	}
	const outcomes = await applyFixes(ctx, findings, readOwned_src_doctor_types(options, "dryRun"));
	return { outcomes, exitCode: await exitAfterFix(options, findings, outcomes, detectCtx) };
}

async function exitAfterFix(
	options: DoctorOptions,
	findings: Finding[],
	outcomes: Awaited<ReturnType<typeof applyFixes>>,
	detectCtx: DetectContext,
): Promise<number> {
	const anyFailed = outcomes.some(
		(outcome) =>
			!readOwned_src_doctor_fixers(outcome, "fixed") &&
			!readOwned_src_doctor_fixers(outcome, "skipped"),
	);
	if (readOwned_src_doctor_types(options, "dryRun")) return 0;
	if (anyFailed) return 3;
	if (outcomes.some((outcome) => readOwned_src_doctor_fixers(outcome, "fixed"))) {
		const remaining = await detectAll(detectCtx);
		return remaining.length > 0 ? 2 : 0;
	}
	return findings.length > 0 ? 1 : 0;
}

async function emitTriage(
	findings: Finding[],
	exitCode: number,
	run: RunPaths,
	outcomes: Awaited<ReturnType<typeof applyFixes>>,
): Promise<void> {
	const actionsPlanned = findings
		.filter((finding) => readOwned_src_doctor_types(finding, "fixable"))
		.map((finding) => readOwned_src_doctor_types(finding, "fmId"));
	const firstFinding = findings[0];
	const recommended =
		findings.length > 0 && firstFinding
			? `stepdown-rule doctor --fix --only=${readOwned_src_doctor_types(firstFinding, "subsystem")}`
			: "stepdown-rule doctor";
	printJson({
		summary: {
			total: findings.length,
			fixable: findings.filter((finding) => readOwned_src_doctor_types(finding, "fixable")).length,
		},
		findings,
		actions_planned: actionsPlanned,
		recommended_command: recommended,
		capabilities_url: "stepdown-rule doctor capabilities --json",
	});
	await writeReport(run, findings, exitCode, outcomes);
}

function emitHumanOrJson(
	options: DoctorOptions,
	runId: string,
	findings: Finding[],
	exitCode: number,
	outcomes: Awaited<ReturnType<typeof applyFixes>>,
): void {
	if (readOwned_src_doctor_types(options, "json") || readOwned_src_doctor_types(options, "robot")) {
		printJson({ schemaVersion: 1, runId, exitCode, findings, fixes: outcomes });
		return;
	}
	console.log(`doctor run ${runId}: ${findings.length} findings`);
	for (const finding of findings) {
		console.log(
			`  [${readOwned_src_doctor_types(finding, "severity")}] ${readOwned_src_doctor_types(finding, "id")}: ${readOwned_src_doctor_types(finding, "title")}`,
		);
		if (readOwned_src_doctor_types(finding, "fixHint"))
			console.log(`      hint: ${readOwned_src_doctor_types(finding, "fixHint")}`);
	}
	if (outcomes.length > 0) {
		console.log(
			`fixes: ${outcomes.filter((outcome) => readOwned_src_doctor_fixers(outcome, "fixed")).length} applied`,
		);
	}
}
