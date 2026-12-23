import { statSync } from "node:fs";
import { resolve } from "node:path";
import { RUNS_DIR } from "../../mutate/paths";
import { listRuns, readActions } from "../run-store";
import { printJson } from "./format";

export async function runLs() {
	const runs = await listRuns();

	const rows = await Promise.all(runs.map(describeRun));

	printJson(rows);

	return 0;
}

async function describeRun(runId: string) {
	const dir = resolve(RUNS_DIR, runId);

	const actions = await readActions(dir);

	return { runId, actionCount: actions.length, exitCode: await exitCodeAt(dir) };
}

export async function exitCodeAt(dir: string) {
	const reportPath = resolve(dir, "report.json");

	if (!(await Bun.file(reportPath).exists())) return 0;

	try {
		const rep = JSON.parse(await Bun.file(reportPath).text());

		return typeof rep.exitCode === "number" ? rep.exitCode : 0;
	} catch {
		return 0;
	}
}

export function directoryExists(runDir: string) {
	try {
		return statSync(runDir).isDirectory();
	} catch {
		return false;
	}
}

export async function runIdFromArg(arg: string) {
	if (arg === "latest") {
		const runs = await listRuns();

		if (runs.length === 0) throw new Error("no runs available");

		const first = runs[0];

		if (first === undefined) throw new Error("no runs available");

		return first;
	}

	return arg;
}
