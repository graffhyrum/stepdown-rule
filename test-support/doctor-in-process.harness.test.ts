import { afterEach, beforeEach, setSystemTime, spyOn } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { ensureDir } from "../src/doctor/mutate/files";
import { createRun } from "../src/doctor/support/run-store";
import type { DetectContext } from "../src/doctor/detectors";
import type { DoctorOptions, Finding } from "../src/doctor/support/types";

export const ORIGINAL_CWD = process.cwd();
export const HANDLER_LOCK_PATH = resolve(ORIGINAL_CWD, ".doctor", "doctor.lock");

export let doctorTestDir = "";

export const doctorIo = {
	logs: [] as string[],
	errors: [] as string[],
	stdout: [] as string[],
	restore: () => {}
};

export function captured() {
	return [...doctorIo.logs, ...doctorIo.stdout].join("\n");
}

export function lastJson<T = unknown>() {
	const logs = [...doctorIo.logs, ...doctorIo.stdout].filter(
		(line) => line.trim().startsWith("{") || line.trim().startsWith("[")
	);
	const raw = logs.at(-1);

	if (raw === undefined) throw new Error("no JSON emitted");

	return JSON.parse(raw) as T;
}

export function doctorOptions(overrides: Partial<DoctorOptions> = {}) {
	return {
		mode: "diagnose",
		fix: false,
		dryRun: false,
		json: false,
		robot: false,
		online: false,
		quick: false,
		gcYes: false,
		...overrides
	} satisfies DoctorOptions;
}

export function detectCtx(overrides: Partial<DetectContext> = {}) {
	return {
		cwd: doctorTestDir,
		patterns: ["src/**/*.ts"],
		quick: true,
		online: false,
		...overrides
	} satisfies DetectContext;
}

export function makeFinding(id: string, fmId: string, fixable = false) {
	return {
		id,
		fmId,
		severity: "medium",
		subsystem: "test",
		title: `finding ${id}`,
		detail: "detail",
		fixable
	} satisfies Finding;
}

export async function makeMutateCtx(runId = "test-run") {
	const run = await createRun(runId);

	return {
		runId,
		runDir: run.runDir,
		actionsPath: run.actionsPath,
		backupsDir: run.backupsDir,
		allowedRoots: [doctorTestDir]
	};
}

export function createRuns(names: string[]) {
	const runsDir = join(doctorTestDir, ".doctor", "runs");

	ensureDir(runsDir);

	for (const name of names) mkdirSync(join(runsDir, name));

	return runsDir;
}

export function setMtime(path: string, iso: string) {
	const when = new Date(iso);

	utimesSync(path, when, when);
}

export function makeHealthyProject() {
	mkdirSync(join(doctorTestDir, "node_modules"));
	ensureDir(join(doctorTestDir, "dist"));
	writeFileSync(join(doctorTestDir, "dist", "cli.js"), "export {};\n");
	writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n.doctor/\n");
}

export function installDoctorInProcessHooks() {
	beforeEach(() => {
		doctorTestDir = mkdtempSync(join(tmpdir(), "stepdown-doctor-inproc-"));
		process.chdir(doctorTestDir);
		ensureDir(dirname(HANDLER_LOCK_PATH));
		doctorIo.logs = [];
		doctorIo.errors = [];
		doctorIo.stdout = [];
		const log = spyOn(console, "log").mockImplementation((...args: unknown[]) => {
			doctorIo.logs.push(args.map((a) => String(a)).join(" "));
		});
		const err = spyOn(console, "error").mockImplementation((...args: unknown[]) => {
			doctorIo.errors.push(args.map((a) => String(a)).join(" "));
		});
		const write = spyOn(process.stdout, "write").mockImplementation(((
			chunk: string | Uint8Array
		) => {
			doctorIo.stdout.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
			return true;
		}) as typeof process.stdout.write);
		doctorIo.restore = () => {
			log.mockRestore();
			err.mockRestore();
			write.mockRestore();
		};
	});

	afterEach(async () => {
		doctorIo.restore();
		setSystemTime();
		await Bun.sleep(10);
		process.chdir(ORIGINAL_CWD);
		rmSync(doctorTestDir, { recursive: true, force: true });
		rmSync(HANDLER_LOCK_PATH, { force: true });
	});
}
