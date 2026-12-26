import { createHash } from "node:crypto";
import { lstatSync, readdirSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { ensureDir } from "../mutate/files";
import { RUNS_DIR } from "../mutate/paths";
import type { RunPaths } from "./types";

export function computeRunId(targetSha: string) {
	const iso = new Date().toISOString().replace(/[:.]/g, "");

	const hash = createHash("sha256")
		.update(targetSha + iso)
		.digest("hex")
		.slice(0, 6);

	return `${iso}__${hash}`;
}

export async function createRun(runId: string) {
	const runDir = resolve(RUNS_DIR, runId);
	const backupsDir = join(runDir, "backups");

	ensureDir(runDir);

	ensureDir(backupsDir);

	const actionsPath = join(runDir, "actions.jsonl");
	const reportJsonPath = join(runDir, "report.json");
	const reportMdPath = join(runDir, "report.md");

	if (!(await Bun.file(actionsPath).exists())) {
		await Bun.write(actionsPath, "");
	}

	await updateLatestSymlink(runDir);

	return {
		runId,
		runDir,
		backupsDir,
		actionsPath,
		reportJsonPath,
		reportMdPath
	} satisfies RunPaths;
}

async function updateLatestSymlink(runDir: string) {
	const latest = resolve(".doctor", "latest");

	try {
		const st = lstatSync(latest);

		if (st.isSymbolicLink() || st.isFile()) await Bun.file(latest).delete();
	} catch {}

	try {
		symlinkSync(runDir, latest, "dir");
	} catch {}
}

export async function listRuns() {
	let entries: string[];

	try {
		entries = readdirSync(RUNS_DIR);
	} catch {
		return [];
	}

	return (
		await Promise.all(
			entries.map(async (name) => {
				const path = resolve(RUNS_DIR, name);

				const st = await Bun.file(path).stat();

				return { name, mtime: st.mtimeMs };
			})
		)
	)
		.sort((a, b) => b.mtime - a.mtime)
		.map((x) => x.name);
}

export async function readActions(runDir: string) {
	const p = join(runDir, "actions.jsonl");

	if (!(await Bun.file(p).exists())) return [];

	const text = await Bun.file(p).text();

	const lines = text.split("\n").filter((l) => l.trim());
	const out: Array<Record<string, unknown>> = [];

	for (const l of lines) {
		try {
			out.push(JSON.parse(l));
		} catch {}
	}

	return out;
}
