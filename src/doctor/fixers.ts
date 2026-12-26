import { readOwned_src_doctor_types } from "./support/types";
import { readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { mutate, type MutateContext } from "./mutate/context";
import { withDoctorLock } from "./mutate/lock";
import { printJson } from "./support/mode-io/format";
import type { DoctorOptions, Finding } from "./support/types";

export interface FixOutcome {
	findingId: string;
	fmId: string;
	fixed: boolean;
	skipped: boolean;
	reason?: string;
	action?: Awaited<ReturnType<typeof mutate>>;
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

		const res = await gcRuns(gcBefore, gcYes, dryRun);

		if (readOwned_src_doctor_fixers(res, "refused")) {
			console.error("gc refused: missing or invalid args");

			return 64;
		}

		const removed = readOwned_src_doctor_fixers(res, "removed");

		printJson(dryRun ? { wouldRemove: removed } : { removed });

		return 0;
	});
}

export async function applyFixes(ctx: MutateContext, findings: Finding[], dryRun: boolean) {
	const outcomes: FixOutcome[] = [];

	for (const f of findings) {
		if (!readOwned_src_doctor_types(f, "fixable")) {
			outcomes.push({
				findingId: readOwned_src_doctor_types(f, "id"),
				fmId: readOwned_src_doctor_types(f, "fmId"),
				fixed: false,
				skipped: true,
				reason: "not auto-fixable"
			});

			continue;
		}

		if (readOwned_src_doctor_types(f, "fmId") === "gitignore_doctor_missing") {
			const gitignorePath = resolve(process.cwd(), ".gitignore");

			if (dryRun) {
				outcomes.push({
					findingId: readOwned_src_doctor_types(f, "id"),
					fmId: readOwned_src_doctor_types(f, "fmId"),
					fixed: false,
					skipped: true,
					reason: "dry-run: would append .doctor/ to .gitignore"
				});

				continue;
			}

			const action = await mutate(ctx, gitignorePath, "append_gitignore_doctor", (current) => {
				const base = current.endsWith("\n") || current === "" ? current : `${current}\n`;

				return `${base}.doctor/\n`;
			});

			outcomes.push({
				findingId: readOwned_src_doctor_types(f, "id"),
				fmId: readOwned_src_doctor_types(f, "fmId"),
				fixed: true,
				skipped: false,
				action
			});
		} else if (readOwned_src_doctor_types(f, "fmId") === "stale_runs") {
			outcomes.push({
				findingId: readOwned_src_doctor_types(f, "id"),
				fmId: readOwned_src_doctor_types(f, "fmId"),
				fixed: false,
				skipped: true,
				reason: "use 'doctor gc --before <date> --yes'"
			});
		} else {
			outcomes.push({
				findingId: readOwned_src_doctor_types(f, "id"),
				fmId: readOwned_src_doctor_types(f, "fmId"),
				fixed: false,
				skipped: true,
				reason: "no fixer implemented"
			});
		}
	}

	return outcomes;
}

export async function gcRuns(before: string, yes: boolean, dryRun = false) {
	if (!yes) return { removed: [], refused: true };

	const cutoff = new Date(before).getTime();

	if (Number.isNaN(cutoff)) return { removed: [], refused: true };

	const runsDir = resolve(process.cwd(), ".doctor", "runs");
	let runsDirExists: boolean;

	try {
		runsDirExists = (await Bun.file(runsDir).stat()).isDirectory();
	} catch {
		runsDirExists = false;
	}

	if (!runsDirExists) return { removed: [], refused: false };

	const removed: string[] = [];

	for (const name of readdirSync(runsDir)) {
		const p = join(runsDir, name);

		try {
			const st = await Bun.file(p).stat();

			if (st.isDirectory() && st.mtimeMs < cutoff) {
				if (!dryRun) rmSync(p, { recursive: true, force: true });

				removed.push(name);
			}
		} catch {}
	}

	return { removed, refused: false };
}

export function readOwned_src_doctor_fixers<T extends object, K extends keyof T>(value: T, key: K) {
	return value[key];
}
