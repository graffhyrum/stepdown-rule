import { readOwned_src_doctor_types } from "../types";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { sha256Buffer, sha256File } from "../mutate";
import { listRuns, readActions } from "./run-store";
import type { Finding, RunPaths } from "../types";

export async function exitCodeAt(dir: string): Promise<number> {
	const reportPath = resolve(dir, "report.json");

	if (!(await Bun.file(reportPath).exists())) return 0;

	try {
		const rep = JSON.parse(await Bun.file(reportPath).text());

		return typeof rep.exitCode === "number" ? rep.exitCode : 0;
	} catch {
		return 0;
	}
}

export async function restoreUndoActions(
	runDir: string,
	dryRun: boolean | undefined,
): Promise<number> {
	const actions = (await readActions(runDir)).reverse();

	let refused = 0;

	for (const action of actions) {
		refused += await restoreOneAction(runDir, action, dryRun);
	}

	return refused;
}

export function directoryExists(runDir: string): boolean {
	try {
		return statSync(runDir).isDirectory();
	} catch {
		return false;
	}
}

export function printJson(obj: unknown): void {
	console.log(JSON.stringify(obj, null, 2));
}

export async function runIdFromArg(arg: string): Promise<string> {
	if (arg === "latest") {
		const runs = await listRuns();

		if (runs.length === 0) throw new Error("no runs available");

		const first = runs[0];

		if (first === undefined) throw new Error("no runs available");

		return first;
	}

	return arg;
}

export function computeRunIdSync(): string {
	const { createHash } = require("node:crypto");
	const iso = new Date().toISOString().replace(/[:.]/g, "");

	const hash = createHash("sha256")
		.update(process.cwd() + iso)
		.digest("hex")
		.slice(0, 6);

	return `${iso}__${hash}`;
}

export async function writeReport(
	run: RunPaths,
	findings: Finding[],
	exitCode: number,
	outcomes: Array<{
		findingId: string;
		fmId: string;
		fixed: boolean;
		skipped: boolean;
		reason?: string;
	}>,
): Promise<void> {
	const report = {
		schemaVersion: 1,
		runId: readOwned_src_doctor_types(run, "runId"),
		exitCode,
		findings,
		fixes: outcomes,
	};

	await Bun.write(
		readOwned_src_doctor_types(run, "reportJsonPath"),
		JSON.stringify(report, null, 2),
	);

	const md = `# Doctor run ${readOwned_src_doctor_types(run, "runId")}\n\nFindings: ${findings.length}\nExit: ${exitCode}\n`;

	await Bun.write(readOwned_src_doctor_types(run, "reportMdPath"), md);
}

async function restoreOneAction(
	runDir: string,
	action: Record<string, unknown>,
	dryRun: boolean | undefined,
): Promise<number> {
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
