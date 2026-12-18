import { resolve } from "node:path";
import { buildCapabilities } from "../support/capabilities";
import { robotDocs } from "../support/docs";
import { printJson } from "../support/mode-io/format";
import { exitCodeAt } from "../support/mode-io/inspect";
import { listRuns, readActions } from "../support/run-store";
import { RUNS_DIR } from "../mutate/paths";

export function runCapabilities() {
	printJson(buildCapabilities());

	return 0;
}

export function runRobotDocs() {
	process.stdout.write(robotDocs());

	return 0;
}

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
