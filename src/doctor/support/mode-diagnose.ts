import type { DoctorOptions, Finding, RunPaths } from "../types";
import { readOwned_src_doctor_types } from "../types";
import { applyFixes, readOwned_src_doctor_fixers, type FixOutcome } from "../fixers";
import { detectAll, type DetectContext } from "../detectors";
import type { MutateContext } from "../mutate";
import { createRun as createRunStore } from "./run-store";
import { computeRunIdSync, printJson, writeReport } from "./mode-io";

interface SettledFindings {
	outcomes: FixOutcome[];
	exitCode: number;
}

interface DoctorResult extends SettledFindings {
	runId: string;
	findings: Finding[];
}

export async function diagnose(options: DoctorOptions, detectCtx: DetectContext): Promise<number> {
	const findings = await detectAll(detectCtx);

	if (readOwned_src_doctor_types(options, "mode") === "explain")
		return explainFinding(findings, readOwned_src_doctor_types(options, "explain"));

	const runId = computeRunIdSync();
	const run = await createRunStore(runId);
	const settled = await settleFindings(options, findings, mutateContextFor(runId, run), detectCtx);
	const result: DoctorResult = { runId, findings, ...settled };

	return reportAndEmit(options, run, result);
}

export function detectContextFor(options: DoctorOptions): DetectContext {
	return {
		cwd: process.cwd(),
		patterns: ["src/**/*.ts"],
		only: readOwned_src_doctor_types(options, "only"),
		quick: readOwned_src_doctor_types(options, "quick"),
		online: readOwned_src_doctor_types(options, "online"),
	};
}

export function needsFixLock(options: DoctorOptions): boolean {
	return (
		readOwned_src_doctor_types(options, "fix") && !readOwned_src_doctor_types(options, "dryRun")
	);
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

function mutateContextFor(runId: string, run: RunPaths): MutateContext {
	return {
		runId,
		runDir: readOwned_src_doctor_types(run, "runDir"),
		actionsPath: readOwned_src_doctor_types(run, "actionsPath"),
		backupsDir: readOwned_src_doctor_types(run, "backupsDir"),
		allowedRoots: [process.cwd()],
	};
}

async function settleFindings(
	options: DoctorOptions,
	findings: Finding[],
	ctx: MutateContext,
	detectCtx: DetectContext,
): Promise<SettledFindings> {
	if (!readOwned_src_doctor_types(options, "fix")) {
		return { outcomes: [], exitCode: findings.length > 0 ? 1 : 0 };
	}

	const outcomes = await applyFixes(ctx, findings, readOwned_src_doctor_types(options, "dryRun"));

	return { outcomes, exitCode: await exitAfterFix(options, findings, outcomes, detectCtx) };
}

async function exitAfterFix(
	options: DoctorOptions,
	findings: Finding[],
	outcomes: FixOutcome[],
	detectCtx: DetectContext,
): Promise<number> {
	if (readOwned_src_doctor_types(options, "dryRun")) return 0;

	if (outcomes.some(isFailedOutcome)) return 3;

	if (outcomes.some(isFixedOutcome)) {
		const remaining = await detectAll(detectCtx);

		return remaining.length > 0 ? 2 : 0;
	}

	return findings.length > 0 ? 1 : 0;
}

function isFailedOutcome(outcome: FixOutcome): boolean {
	return (
		!readOwned_src_doctor_fixers(outcome, "fixed") &&
		!readOwned_src_doctor_fixers(outcome, "skipped")
	);
}

function isFixedOutcome(outcome: FixOutcome): boolean {
	return readOwned_src_doctor_fixers(outcome, "fixed");
}

async function reportAndEmit(
	options: DoctorOptions,
	run: RunPaths,
	result: DoctorResult,
): Promise<number> {
	if (readOwned_src_doctor_types(options, "mode") === "robot-triage") {
		await emitTriage(run, result);

		return result.exitCode;
	}

	await writeReport(run, result.findings, result.exitCode, result.outcomes);

	emitHumanOrJson(options, result);

	return result.exitCode;
}

async function emitTriage(run: RunPaths, result: DoctorResult): Promise<void> {
	const fixable = result.findings.filter(isFixable);
	const firstFinding = result.findings[0];

	printJson({
		summary: { total: result.findings.length, fixable: fixable.length },
		findings: result.findings,
		actions_planned: fixable.map((finding) => readOwned_src_doctor_types(finding, "fmId")),
		recommended_command: firstFinding
			? `stepdown-rule doctor --fix --only=${readOwned_src_doctor_types(firstFinding, "subsystem")}`
			: "stepdown-rule doctor",
		capabilities_url: "stepdown-rule doctor capabilities --json",
	});

	await writeReport(run, result.findings, result.exitCode, result.outcomes);
}

function isFixable(finding: Finding): boolean {
	return readOwned_src_doctor_types(finding, "fixable");
}

function emitHumanOrJson(options: DoctorOptions, result: DoctorResult): void {
	if (readOwned_src_doctor_types(options, "json") || readOwned_src_doctor_types(options, "robot")) {
		printJson({
			schemaVersion: 1,
			runId: result.runId,
			exitCode: result.exitCode,
			findings: result.findings,
			fixes: result.outcomes,
		});

		return;
	}

	console.log(`doctor run ${result.runId}: ${result.findings.length} findings`);

	for (const finding of result.findings) printFinding(finding);

	if (result.outcomes.length > 0) {
		console.log(`fixes: ${result.outcomes.filter(isFixedOutcome).length} applied`);
	}
}

function printFinding(finding: Finding): void {
	const severity = readOwned_src_doctor_types(finding, "severity");
	const id = readOwned_src_doctor_types(finding, "id");
	const title = readOwned_src_doctor_types(finding, "title");

	console.log(`  [${severity}] ${id}: ${title}`);

	const hint = readOwned_src_doctor_types(finding, "fixHint");

	if (hint) console.log(`      hint: ${hint}`);
}
