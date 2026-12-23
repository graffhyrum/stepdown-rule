import { afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	readdirSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { buildCapabilities, DOCTOR_CONTRACT_VERSION, SCHEMA_VERSION } from "../src/doctor/support/capabilities";
import { detectAll, type DetectContext } from "../src/doctor/detectors";
import { robotDocs } from "../src/doctor/support/docs";
import { applyFixes, gcRuns } from "../src/doctor/fixers";
import { runDoctor } from "../src/doctor/handler";
import { acquireLock } from "../src/doctor/mutate/lock";
import { atomicWriteFile, ensureDir, sha256Buffer, sha256File } from "../src/doctor/mutate/files";
import { isPathAllowed } from "../src/doctor/mutate/paths";
import { mutate, type MutateContext } from "../src/doctor/mutate/context";
import { computeRunId, createRun, listRuns, readActions } from "../src/doctor/support/run-store";
import type { DoctorOptions, Finding } from "../src/doctor/support/types";

const ORIGINAL_CWD = process.cwd();
// handler.ts resolves its lock path once, at module load time, from the cwd at
// that moment. It is imported above while cwd is still the package root.
const HANDLER_LOCK_PATH = resolve(ORIGINAL_CWD, ".doctor", "doctor.lock");

let dir: string;

const io = {
	logs: [] as string[],
	errors: [] as string[],
	stdout: [] as string[],
	restore: () => {},
};

function captured(): string {
	return [...io.logs, ...io.stdout].join("\n");
}

function lastJson<T = unknown>(): T {
	const logs = [...io.logs, ...io.stdout].filter((line) => line.trim().startsWith("{") || line.trim().startsWith("["));
	const raw = logs.at(-1);
	if (raw === undefined) throw new Error("no JSON emitted");
	return JSON.parse(raw) as T;
}

function options(overrides: Partial<DoctorOptions> = {}): DoctorOptions {
	return {
		mode: "diagnose",
		fix: false,
		dryRun: false,
		json: false,
		robot: false,
		online: false,
		quick: false,
		gcYes: false,
		...overrides,
	};
}

function detectCtx(overrides: Partial<DetectContext> = {}): DetectContext {
	return {
		cwd: dir,
		patterns: ["src/**/*.ts"],
		quick: true,
		online: false,
		...overrides,
	};
}

function makeFinding(id: string, fmId: string, fixable = false): Finding {
	return {
		id,
		fmId,
		severity: "medium",
		subsystem: "test",
		title: `finding ${id}`,
		detail: "detail",
		fixable,
	};
}

async function makeCtx(runId = "test-run"): Promise<MutateContext> {
	const run = await createRun(runId);
	return {
		runId,
		runDir: run.runDir,
		actionsPath: run.actionsPath,
		backupsDir: run.backupsDir,
		allowedRoots: [dir],
	};
}

function createRuns(names: string[]): string {
	const runsDir = join(dir, ".doctor", "runs");
	ensureDir(runsDir);
	for (const name of names) mkdirSync(join(runsDir, name));
	return runsDir;
}

function setMtime(path: string, iso: string): void {
	const when = new Date(iso);
	utimesSync(path, when, when);
}

/** A clean project with no findings for the quick detectors. */
function makeHealthyProject(): void {
	mkdirSync(join(dir, "node_modules"));
	ensureDir(join(dir, "dist"));
	writeFileSync(join(dir, "dist", "cli.js"), "export {};\n");
	writeFileSync(join(dir, ".gitignore"), "node_modules\n.doctor/\n");
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "stepdown-doctor-inproc-"));
	process.chdir(dir);
	// The handler captured its lock path at import time; its parent must stay
	// available even though each test runs in a different temp cwd.
	ensureDir(dirname(HANDLER_LOCK_PATH));
	io.logs = [];
	io.errors = [];
	io.stdout = [];
	const log = spyOn(console, "log").mockImplementation((...args: unknown[]) => {
		io.logs.push(args.map((a) => String(a)).join(" "));
	});
	const err = spyOn(console, "error").mockImplementation((...args: unknown[]) => {
		io.errors.push(args.map((a) => String(a)).join(" "));
	});
	const write = spyOn(process.stdout, "write").mockImplementation(((chunk: string | Uint8Array) => {
		io.stdout.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
		return true;
	}) as typeof process.stdout.write);
	io.restore = () => {
		log.mockRestore();
		err.mockRestore();
		write.mockRestore();
	};
});

afterEach(async () => {
	io.restore();
	setSystemTime();
	// handler.ts writes one report without awaiting it; let those writes settle
	// before the temp directory is removed.
	await Bun.sleep(10);
	process.chdir(ORIGINAL_CWD);
	rmSync(dir, { recursive: true, force: true });
	rmSync(HANDLER_LOCK_PATH, { force: true });
});

describe("capabilities and docs", () => {
	test("buildCapabilities reports the contract shape", () => {
		const caps = buildCapabilities();
		expect(caps.tool).toBe("stepdown-rule");
		expect(caps.toolVersion).toMatch(/^\d+\.\d+\.\d+/);
		expect(caps.doctorVersion).toBe("0.1.0");
		expect(caps.doctorContractVersion).toBe(DOCTOR_CONTRACT_VERSION);
		expect(caps.schemaVersion).toBe(SCHEMA_VERSION);
		expect(caps.doctorContractVersion).toBe(1);
		expect(caps.detectors).toEqual([
			"node_modules_missing",
			"build_artifact_missing",
			"config_invalid",
			"gitignore_doctor_missing",
			"no_files_matched",
			"parse_error",
			"stale_runs",
		]);
		expect(caps.fixers).toEqual(["gitignore_doctor_missing"]);
		expect(caps.exitCodes[0]).toBe("healthy");
		expect(caps.exitCodes[1]).toBe("findings present (no --fix)");
		expect(caps.exitCodes[2]).toBe("fix attempted, partial");
		expect(caps.exitCodes[3]).toBe("fix failed and rolled back");
		expect(caps.exitCodes[4]).toBe("refused unsafe");
		expect(caps.exitCodes[5]).toBe("concurrency lost (lock held)");
		expect(caps.exitCodes[64]).toBe("usage error");
		expect(caps.exitCodes[66]).toBe("no input");
		expect(caps.exitCodes[73]).toBe("cannot create output");
		expect(caps.exitCodes[74]).toBe("I/O error");
		expect(caps.envVars).toEqual(["NO_COLOR", "FORCE_COLOR"]);
		expect(caps.runArtifactSchema.runDir).toBe(".doctor/runs/<run-id>/");
		expect(caps.runArtifactSchema.files).toEqual([
			"report.json",
			"report.md",
			"actions.jsonl",
			"backups/",
			"stdout.json",
			"stderr.log",
			"undo.sh",
		]);
	});

	test("robotDocs lists every subcommand and the exit-code legend", () => {
		const docs = robotDocs();
		for (const command of [
			"stepdown-rule doctor",
			"stepdown-rule doctor --fix",
			"stepdown-rule doctor --dry-run --fix",
			"stepdown-rule doctor --explain <id>",
			"stepdown-rule doctor undo <run-id|latest>",
			"stepdown-rule doctor capabilities --json",
			"stepdown-rule doctor health",
			"stepdown-rule doctor robot-docs",
			"stepdown-rule doctor ls",
			"stepdown-rule doctor --robot-triage",
			"stepdown-rule doctor --quick",
			"stepdown-rule doctor --json|--robot",
			"stepdown-rule doctor --online",
			"stepdown-rule doctor --only=<subs,...>",
			"stepdown-rule doctor gc --before <date> --yes",
		]) {
			expect(docs).toContain(command);
		}
		expect(docs).toContain("Exit codes:");
		expect(docs).toContain("64 usage");
		expect(docs).toContain("66 no input");
		expect(docs).toContain("74 I/O error");
	});
});

describe("detectAll", () => {
	test("bare cwd reports missing dependencies, artifact, gitignore and files", async () => {
		const findings = await detectAll(detectCtx({ quick: false }));
		const fmIds = findings.map((f) => f.fmId);
		expect(fmIds).toContain("node_modules_missing");
		expect(fmIds).toContain("build_artifact_missing");
		expect(fmIds).toContain("gitignore_doctor_missing");
		expect(fmIds).toContain("no_files_matched");
		const gitignore = findings.find((f) => f.fmId === "gitignore_doctor_missing");
		expect(gitignore?.fixable).toBe(true);
		expect(gitignore?.evidence).toBe(resolve(dir, ".gitignore"));
		const nodeModules = findings.find((f) => f.fmId === "node_modules_missing");
		expect(nodeModules?.severity).toBe("high");
		expect(nodeModules?.fixable).toBe(false);
	});

	test("invalid .stepdownrc.json produces a config_invalid finding", async () => {
		writeFileSync(join(dir, ".stepdownrc.json"), "{ not json");
		const findings = await detectAll(detectCtx());
		const config = findings.find((f) => f.fmId === "config_invalid");
		expect(config).toBeDefined();
		expect(config?.detail).toContain("Invalid JSON");
		expect(config?.evidence).toBe(resolve(dir, ".stepdownrc.json"));
	});

	test("a valid config does not produce config_invalid", async () => {
		writeFileSync(join(dir, ".stepdownrc.json"), "{}");
		const findings = await detectAll(detectCtx());
		expect(findings.map((f) => f.fmId)).not.toContain("config_invalid");
	});

	test("a schema-invalid config produces config_invalid with the validation detail", async () => {
		writeFileSync(join(dir, ".stepdownrc.json"), JSON.stringify({ ignore: [42] }));
		const findings = await detectAll(detectCtx());
		const config = findings.find((f) => f.fmId === "config_invalid");
		expect(config?.detail).toContain("Config validation failed");
	});

	test("gitignore already containing .doctor/ suppresses the gitignore finding", async () => {
		writeFileSync(join(dir, ".gitignore"), "node_modules\n.doctor/\n");
		const findings = await detectAll(detectCtx());
		expect(findings.map((f) => f.fmId)).not.toContain("gitignore_doctor_missing");
	});

	test("quick mode suppresses no_files_matched", async () => {
		const quick = await detectAll(detectCtx({ quick: true }));
		const full = await detectAll(detectCtx({ quick: false }));
		expect(quick.map((f) => f.fmId)).not.toContain("no_files_matched");
		expect(full.map((f) => f.fmId)).toContain("no_files_matched");
	});

	test("a broken .ts symlink is surfaced as parse_error", async () => {
		ensureDir(join(dir, "src"));
		symlinkSync("does-not-exist.ts", join(dir, "src", "broken.ts"));
		const findings = await detectAll(detectCtx({ quick: false }));
		const parse = findings.find((f) => f.fmId === "parse_error");
		expect(parse).toBeDefined();
		expect(parse?.evidence).toContain("broken.ts");
		expect(parse?.fixable).toBe(false);
	});

	test("valid .ts files are resolved and parsed without a parse_error", async () => {
		ensureDir(join(dir, "src"));
		writeFileSync(join(dir, "src", "ok.ts"), "export const ok = 1;\n");
		const findings = await detectAll(detectCtx({ quick: false }));
		expect(findings.map((f) => f.fmId)).not.toContain("parse_error");
		expect(findings.map((f) => f.fmId)).not.toContain("no_files_matched");
	});

	test("a glob that cannot be resolved produces file_resolution_error", async () => {
		writeFileSync(join(dir, "file.txt"), "not a directory");
		const ctx = detectCtx({ quick: false, patterns: [join(dir, "file.txt", "**", "*.ts")] });
		const findings = await detectAll(ctx);
		const error = findings.find((f) => f.fmId === "file_resolution_error");
		expect(error?.severity).toBe("high");
		expect(error?.detail).toContain("ENOTDIR");
		expect(findings.map((f) => f.fmId)).not.toContain("parse_error");
		expect(findings.map((f) => f.fmId)).not.toContain("no_files_matched");
	});

	test("full detection reports both unmatched files and parse errors from one scan", async () => {
		ensureDir(join(dir, "src"));
		symlinkSync("does-not-exist.ts", join(dir, "src", "broken.ts"));
		const findings = await detectAll(detectCtx({ quick: false }));
		expect(findings.map((f) => f.fmId)).toContain("parse_error");
		expect(findings.map((f) => f.fmId)).not.toContain("no_files_matched");
		expect(findings.map((f) => f.fmId)).not.toContain("file_resolution_error");
	});

	test("more than 20 runs produces a fixable stale_runs finding", async () => {
		const names = Array.from({ length: 21 }, (_, i) => `run-${String(i).padStart(2, "0")}`);
		createRuns(names);
		const findings = await detectAll(detectCtx());
		const stale = findings.find((f) => f.fmId === "stale_runs");
		expect(stale).toBeDefined();
		expect(stale?.detail).toBe("21 runs in .doctor/runs/.");
		expect(stale?.fixable).toBe(true);
		expect(stale?.fixHint).toContain("doctor gc");
	});

	test("exactly 20 runs does not produce stale_runs", async () => {
		const names = Array.from({ length: 20 }, (_, i) => `run-${String(i).padStart(2, "0")}`);
		createRuns(names);
		const findings = await detectAll(detectCtx());
		expect(findings.map((f) => f.fmId)).not.toContain("stale_runs");
	});

	test("--only filters by subsystem and by fmId", async () => {
		const bySubsystem = await detectAll(detectCtx({ only: ["vcs"] }));
		expect(bySubsystem.map((f) => f.fmId)).toEqual(["gitignore_doctor_missing"]);
		const byFmId = await detectAll(detectCtx({ only: ["build_artifact_missing"] }));
		expect(byFmId.map((f) => f.fmId)).toEqual(["build_artifact_missing"]);
		const none = await detectAll(detectCtx({ only: ["unknown-subsystem"] }));
		expect(none).toEqual([]);
	});
});

describe("applyFixes", () => {
	test("non-fixable findings are skipped with a reason", async () => {
		const ctx = await makeCtx();
		const f = makeFinding("node_modules_missing-0", "node_modules_missing");
		const outcomes = await applyFixes(ctx, [f], false);
		expect(outcomes).toEqual([
			{
				findingId: "node_modules_missing-0",
				fmId: "node_modules_missing",
				fixed: false,
				skipped: true,
				reason: "not auto-fixable",
			},
		]);
	});

	test("dry-run leaves .gitignore untouched and reports the plan", async () => {
		const ctx = await makeCtx();
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		const outcomes = await applyFixes(ctx, [makeFinding("git-0", "gitignore_doctor_missing", true)], true);
		expect(outcomes[0]?.skipped).toBe(true);
		expect(outcomes[0]?.reason).toContain("dry-run: would append .doctor/");
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n");
	});

	test("a real fix appends .doctor/ and records backup + hashes", async () => {
		const ctx = await makeCtx();
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		const outcomes = await applyFixes(ctx, [makeFinding("git-0", "gitignore_doctor_missing", true)], false);
		expect(outcomes[0]?.fixed).toBe(true);
		expect(outcomes[0]?.skipped).toBe(false);
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
		expect(readFileSync(join(ctx.backupsDir, ".gitignore"), "utf8")).toBe("node_modules\n");
		const lines = readFileSync(ctx.actionsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
		expect(lines).toHaveLength(1);
		const record = lines[0] as {
			path: string;
			op: string;
			beforeHash: string;
			afterHash: string;
			runId: string;
		};
		expect(record.op).toBe("append_gitignore_doctor");
		expect(record.path).toBe(resolve(dir, ".gitignore"));
		expect(record.runId).toBe(ctx.runId);
		expect(record.beforeHash).toBe(sha256Buffer(Buffer.from("node_modules\n")));
		expect(record.afterHash).toBe(sha256Buffer(Buffer.from("node_modules\n.doctor/\n")));
		expect(outcomes[0]?.action?.afterHash).toBe(record.afterHash);
	});

	test("stale_runs and unknown fixable ids are skipped with hints", async () => {
		const ctx = await makeCtx();
		const outcomes = await applyFixes(
			ctx,
			[makeFinding("stale-0", "stale_runs", true), makeFinding("custom-0", "unknown_fixer", true)],
			false,
		);
		expect(outcomes[0]?.reason).toContain("doctor gc");
		expect(outcomes[1]?.reason).toBe("no fixer implemented");
		expect(outcomes.every((o) => !o.fixed && o.skipped)).toBe(true);
	});
});

describe("gcRuns", () => {
	test("no runs dir is not a refusal", () => {
		expect(gcRuns("2020-01-01", true)).toEqual({ removed: [], refused: false });
	});

	test("missing yes or an invalid date refuses", () => {
		createRuns(["old"]);
		expect(gcRuns("2999-01-01", false)).toEqual({ removed: [], refused: true });
		expect(gcRuns("not-a-date", true)).toEqual({ removed: [], refused: true });
	});

	test("dry-run lists old runs without deleting them", () => {
		const runsDir = createRuns(["old"]);
		setMtime(join(runsDir, "old"), "2001-01-01T00:00:00Z");
		expect(gcRuns("2020-01-01", true, true)).toEqual({ removed: ["old"], refused: false });
		expect(readdirSync(runsDir)).toEqual(["old"]);
	});

	test("unreadable run entries are skipped", () => {
		const runsDir = createRuns(["old"]);
		symlinkSync("missing-target", join(runsDir, "broken"));
		expect(gcRuns("2020-01-01", true)).toEqual({ removed: [], refused: false });
		expect(readdirSync(runsDir).sort()).toEqual(["broken", "old"]);
	});

	test("real run deletes only runs older than the cutoff", () => {
		const runsDir = createRuns(["old", "new"]);
		setMtime(join(runsDir, "old"), "2001-01-01T00:00:00Z");
		setMtime(join(runsDir, "new"), "2999-01-01T00:00:00Z");
		const res = gcRuns("2020-01-01", true);
		expect(res.refused).toBe(false);
		expect(res.removed).toEqual(["old"]);
		expect(readdirSync(runsDir)).toEqual(["new"]);
	});
});

describe("mutate", () => {
	test("rejects paths outside the allowed roots", async () => {
		const ctx = await makeCtx();
		expect(isPathAllowed(join(dir, "ok.txt"), [dir])).toBe(true);
		expect(isPathAllowed(join(tmpdir(), "outside.txt"), [dir])).toBe(false);
		expect(mutate(ctx, join(tmpdir(), "outside.txt"), "append", (s) => `${s}x`)).rejects.toThrow(
			"mutate refused: path outside allowed roots",
		);
	});

	test("transforms an existing file, backs it up and appends an action", async () => {
		const ctx = await makeCtx();
		const target = join(dir, "target.txt");
		writeFileSync(target, "old");
		const record = await mutate(ctx, target, "replace", (current) => `${current}-new`);
		expect(readFileSync(target, "utf8")).toBe("old-new");
		expect(record.path).toBe(target);
		expect(record.op).toBe("replace");
		expect(record.beforeHash).toBe(sha256Buffer(Buffer.from("old")));
		expect(record.afterHash).toBe(sha256Buffer(Buffer.from("old-new")));
		expect(await sha256File(target)).toBe(record.afterHash);
		expect(readFileSync(join(ctx.backupsDir, "target.txt"), "utf8")).toBe("old");
		const rows = readFileSync(ctx.actionsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
		expect(rows).toEqual([record]);
	});

	test("a missing target is backed up as empty and transformed from empty input", async () => {
		const ctx = await makeCtx();
		const target = join(dir, "nested", "created.txt");
		let seen = "not called";
		const record = await mutate(ctx, target, "create", (current) => {
			seen = current;
			return "created";
		});
		expect(seen).toBe("");
		expect(readFileSync(target, "utf8")).toBe("created");
		expect(readFileSync(join(ctx.backupsDir, "nested", "created.txt"), "utf8")).toBe("");
		expect(record.beforeHash).toBe(sha256Buffer(Buffer.from("")));
	});

	test("a second mutate appends another JSONL record", async () => {
		const ctx = await makeCtx();
		const target = join(dir, "target.txt");
		writeFileSync(target, "a");
		await mutate(ctx, target, "one", (s) => `${s}1`);
		await mutate(ctx, target, "two", (s) => `${s}2`);
		const rows = readFileSync(ctx.actionsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
		expect(rows.map((r) => r.op)).toEqual(["one", "two"]);
		expect(readFileSync(target, "utf8")).toBe("a12");
	});

	test("atomicWriteFile creates parent dirs and leaves no temp file", async () => {
		const target = join(dir, "deep", "nested", "file.txt");
		await atomicWriteFile(target, "payload");
		expect(readFileSync(target, "utf8")).toBe("payload");
		expect(readdirSync(dirname(target)).some((n) => n.includes(".tmp."))).toBe(false);
		await atomicWriteFile(target, Buffer.from("buffer payload"));
		expect(readFileSync(target, "utf8")).toBe("buffer payload");
	});

	test("sha256Buffer and sha256File match known digests", async () => {
		const digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
		expect(sha256Buffer(Buffer.from("abc"))).toBe(digest);
		const target = join(dir, "abc.txt");
		writeFileSync(target, "abc");
		expect(await sha256File(target)).toBe(digest);
	});

	test("ensureDir is idempotent", () => {
		const nested = join(dir, "a", "b", "c");
		ensureDir(nested);
		ensureDir(nested);
		expect(lstatSync(nested).isDirectory()).toBe(true);
	});

	test("acquireLock is exclusive and release removes the lock", async () => {
		const lockPath = join(dir, "doctor.lock");
		const lock = await acquireLock(lockPath);
		expect(lock).not.toBeNull();
		expect(readFileSync(lockPath, "utf8")).toBe(String(process.pid));
		expect(await acquireLock(lockPath)).toBeNull();
		await lock?.release();
		expect(existsSync(lockPath)).toBe(false);
		const second = await acquireLock(lockPath);
		expect(second).not.toBeNull();
		// release is a no-op if the lock was already removed externally
		rmSync(lockPath);
		await second?.release();
		expect(existsSync(lockPath)).toBe(false);
	});
});

describe("run-store", () => {
	test("computeRunId is shaped like a timestamp plus hash and is deterministic", () => {
		setSystemTime(new Date("2026-01-02T03:04:05.678Z"));
		const id = computeRunId("abc");
		expect(id).toMatch(/^\d{4}-\d{2}-\d{2}T\d{9}Z__[0-9a-f]{6}$/);
		expect(computeRunId("abc")).toBe(id);
		expect(computeRunId("different")).not.toBe(id);
	});

	test("createRun creates all paths, dirs, empty actions and latest symlink", async () => {
		const run = await createRun("run-a");
		expect(Object.keys(run)).toEqual([
			"runId",
			"runDir",
			"backupsDir",
			"actionsPath",
			"reportJsonPath",
			"reportMdPath",
		]);
		expect(run.runId).toBe("run-a");
		expect(run.runDir).toBe(resolve(".doctor", "runs", "run-a"));
		expect(lstatSync(run.runDir).isDirectory()).toBe(true);
		expect(lstatSync(run.backupsDir).isDirectory()).toBe(true);
		expect(readFileSync(run.actionsPath, "utf8")).toBe("");
		expect(existsSync(run.reportJsonPath)).toBe(false);
		expect(existsSync(run.reportMdPath)).toBe(false);
		const latest = resolve(".doctor", "latest");
		expect(lstatSync(latest).isSymbolicLink()).toBe(true);
		expect(readlinkSync(latest)).toBe(run.runDir);
		// a second run replaces the latest symlink instead of failing
		const second = await createRun("run-b");
		expect(readlinkSync(resolve(".doctor", "latest"))).toBe(second.runDir);
	});

	test("createRun tolerates a non-symlink .doctor/latest", async () => {
		await createRun("run-a");
		rmSync(resolve(".doctor", "latest"), { force: true });
		mkdirSync(resolve(".doctor", "latest"));
		const run = await createRun("run-b");
		expect(run.runId).toBe("run-b");
		expect(lstatSync(resolve(".doctor", "latest")).isDirectory()).toBe(true);
	});

	test("listRuns is empty without a runs dir and sorted newest first", async () => {
		expect(await listRuns()).toEqual([]);
		const runsDir = createRuns(["older", "newer"]);
		setMtime(join(runsDir, "older"), "2001-01-01T00:00:00Z");
		setMtime(join(runsDir, "newer"), "2002-01-01T00:00:00Z");
		expect(await listRuns()).toEqual(["newer", "older"]);
	});

	test("readActions handles missing, malformed and valid JSONL", async () => {
		const run = await createRun("run-actions");
		expect(await readActions(run.runDir)).toEqual([]);
		writeFileSync(
			run.actionsPath,
			`${JSON.stringify({ path: "a", op: "one" })}\nnot json\n\n${JSON.stringify({ path: "b", op: "two" })}\n`,
		);
		expect(await readActions(run.runDir)).toEqual([
			{ path: "a", op: "one" },
			{ path: "b", op: "two" },
		]);
	});
});

describe("runDoctor", () => {
	test("health emits healthy for a clean project", async () => {
		makeHealthyProject();
		expect(await runDoctor(options({ mode: "health" }))).toBe(0);
		expect(captured()).toContain("healthy");
		expect(io.logs).toEqual(["healthy"]);
	});

	test("health emits unhealthy when high-severity findings exist", async () => {
		expect(await runDoctor(options({ mode: "health" }))).toBe(1);
		expect(io.logs.some((line) => line.startsWith("unhealthy:"))).toBe(true);
	});

	test("capabilities mode prints capabilities JSON", async () => {
		expect(await runDoctor(options({ mode: "capabilities" }))).toBe(0);
		const caps = lastJson<{ tool: string; doctorContractVersion: number }>();
		expect(caps.tool).toBe("stepdown-rule");
		expect(caps.doctorContractVersion).toBe(1);
	});

	test("robot-docs mode writes the handbook to stdout", async () => {
		expect(await runDoctor(options({ mode: "robot-docs" }))).toBe(0);
		expect(io.stdout.join("")).toBe(robotDocs());
		expect(io.logs).toEqual([]);
	});

	test("ls prints JSON rows with action counts and exit codes", async () => {
		expect(await runDoctor(options({ mode: "ls" }))).toBe(0);
		expect(lastJson()).toEqual([]);
		const run = await createRun("ls-run");
		writeFileSync(run.actionsPath, `${JSON.stringify({ path: "x" })}\n`);
		writeFileSync(run.reportJsonPath, JSON.stringify({ exitCode: 2 }));
		io.logs = [];
		expect(await runDoctor(options({ mode: "ls" }))).toBe(0);
		expect(lastJson()).toEqual([{ runId: "ls-run", actionCount: 1, exitCode: 2 }]);
		// a malformed report falls back to exit code 0
		writeFileSync(run.reportJsonPath, "not json");
		io.logs = [];
		expect(await runDoctor(options({ mode: "ls" }))).toBe(0);
		expect(lastJson()).toEqual([{ runId: "ls-run", actionCount: 1, exitCode: 0 }]);
	});

	test("gc returns 64 when --before or --yes is missing", async () => {
		expect(await runDoctor(options({ mode: "gc" }))).toBe(64);
		expect(io.errors.join(" ")).toContain("gc requires --before <date> and --yes");
		expect(await runDoctor(options({ mode: "gc", gcBefore: "2999-01-01" }))).toBe(64);
	});

	test("gc returns 64 for an invalid date", async () => {
		expect(await runDoctor(options({ mode: "gc", gcBefore: "garbage", gcYes: true }))).toBe(64);
		expect(io.errors.join(" ")).toContain("gc refused: missing or invalid args");
	});

	test("gc returns 5 while the lock is held", async () => {
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(options({ mode: "gc", gcBefore: "2999-01-01", gcYes: true }))).toBe(5);
		expect(io.errors.join(" ")).toContain("concurrency lost");
	});

	test("gc prints removed runs and wouldRemove in dry-run", async () => {
		const runsDir = createRuns(["run-old"]);
		setMtime(join(runsDir, "run-old"), "2001-01-01T00:00:00Z");
		expect(
			await runDoctor(options({ mode: "gc", gcBefore: "2020-01-01", gcYes: true, dryRun: true })),
		).toBe(0);
		expect(lastJson()).toEqual({ wouldRemove: ["run-old"] });
		expect(readdirSync(runsDir)).toEqual(["run-old"]);
		io.logs = [];
		expect(await runDoctor(options({ mode: "gc", gcBefore: "2020-01-01", gcYes: true }))).toBe(0);
		expect(lastJson()).toEqual({ removed: ["run-old"] });
		expect(readdirSync(runsDir)).toEqual([]);
	});

	test("undo returns 66 for a missing run", async () => {
		expect(await runDoctor(options({ mode: "undo", undo: "does-not-exist" }))).toBe(66);
		expect(io.errors.join(" ")).toContain("run not found: does-not-exist");
	});

	test("undo latest propagates an error when there are no runs", async () => {
		expect(runDoctor(options({ mode: "undo", undo: "latest" }))).rejects.toThrow(
			"no runs available",
		);
	});

	test("undo restores a target still holding the fix", async () => {
		makeHealthyProject();
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		expect(await runDoctor(options({ fix: true, quick: true }))).toBe(0);
		const [runId] = await listRuns();
		expect(runId).toBeDefined();
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
		io.logs = [];
		expect(await runDoctor(options({ mode: "undo", undo: "latest" }))).toBe(0);
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n");
		expect(io.logs.join(" ")).toContain(`undone run ${runId as string}`);
	});

	test("undo skips actions without a backup or whose target is unchanged", async () => {
		const run = await createRun("manual-undo");
		const untouched = join(dir, "untouched.txt");
		writeFileSync(untouched, "original");
		writeFileSync(join(run.backupsDir, "untouched.txt"), "original");
		const missing = join(dir, "missing-target.txt");
		writeFileSync(join(run.backupsDir, "missing-target.txt"), "");
		const rows = [
			{ path: join(dir, "no-backup.txt"), beforeHash: "a", afterHash: "b" },
			{
				path: untouched,
				beforeHash: sha256Buffer(Buffer.from("original")),
				afterHash: "not-the-current-hash",
			},
			{ path: missing, beforeHash: sha256Buffer(Buffer.from("")), afterHash: "b" },
		];
		writeFileSync(
			run.actionsPath,
			`${rows.map((row) => JSON.stringify(row)).join("\n")}\n`,
		);
		expect(await runDoctor(options({ mode: "undo", undo: "manual-undo" }))).toBe(0);
		expect(readFileSync(untouched, "utf8")).toBe("original");
	});

	test("undo refuses when the target was edited after the fix", async () => {
		makeHealthyProject();
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		await runDoctor(options({ fix: true, quick: true }));
		const [runId] = await listRuns();
		writeFileSync(join(dir, ".gitignore"), "node_modules\n.doctor/\nmine\n");
		expect(await runDoctor(options({ mode: "undo", undo: runId as string }))).toBe(4);
		expect(io.errors.join(" ")).toContain("changed after the fix");
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\nmine\n");
	});

	test("undo --dry-run prints the restore plan but changes nothing", async () => {
		makeHealthyProject();
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		await runDoctor(options({ fix: true, quick: true }));
		const [runId] = await listRuns();
		io.logs = [];
		expect(await runDoctor(options({ mode: "undo", undo: runId as string, dryRun: true }))).toBe(0);
		expect(io.logs.join(" ")).toContain("would restore");
		expect(io.logs.join(" ")).toContain("dry-run: nothing restored");
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
	});

	test("explain finds a known finding and returns 66 for an unknown id", async () => {
		const findings = await detectAll(detectCtx());
		const target = findings.find((f) => f.fmId === "node_modules_missing");
		expect(target).toBeDefined();
		const expectedId = target?.id ?? "";
		expect(await runDoctor(options({ mode: "explain", explain: expectedId }))).toBe(0);
		expect(lastJson<{ id: string }>().id).toBe(expectedId);
		expect(await runDoctor(options({ mode: "explain", explain: "nope" }))).toBe(66);
		expect(io.errors.join(" ")).toContain("finding not found: nope");
	});

	test("diagnose prints human output for a clean project and for findings", async () => {
		makeHealthyProject();
		expect(await runDoctor(options({ quick: true }))).toBe(0);
		expect(io.logs.join(" ")).toContain("0 findings");
		const other = mkdtempSync(join(tmpdir(), "stepdown-doctor-other-"));
		try {
			process.chdir(other);
			io.logs = [];
			expect(await runDoctor(options({ quick: true }))).toBe(1);
			const text = io.logs.join("\n");
			expect(text).toContain("[high] node_modules_missing-0");
			expect(text).toContain("hint:");
			expect(text).toContain("doctor run");
		} finally {
			process.chdir(dir);
			rmSync(other, { recursive: true, force: true });
		}
	});

	test("diagnose --json and --robot emit a stable JSON envelope and write reports", async () => {
		expect(await runDoctor(options({ json: true, quick: true }))).toBe(1);
		const envelope = lastJson<{ schemaVersion: number; runId: string; exitCode: number; findings: Finding[]; fixes: unknown[] }>();
		expect(envelope.schemaVersion).toBe(1);
		expect(envelope.exitCode).toBe(1);
		expect(envelope.findings.length).toBeGreaterThan(0);
		expect(envelope.fixes).toEqual([]);
		const runDir = resolve(".doctor", "runs", envelope.runId);
		await Bun.sleep(10);
		expect(JSON.parse(readFileSync(join(runDir, "report.json"), "utf8")).exitCode).toBe(1);
		expect(readFileSync(join(runDir, "report.md"), "utf8")).toContain(`# Doctor run ${envelope.runId}`);
		io.logs = [];
		expect(await runDoctor(options({ robot: true, quick: true }))).toBe(1);
		expect(lastJson<{ schemaVersion: number }>().schemaVersion).toBe(1);
	});

	test("fix --dry-run exits 0 without changing files", async () => {
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		expect(await runDoctor(options({ fix: true, dryRun: true, quick: true }))).toBe(0);
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n");
	});

	test("fix exits 2 when findings remain after a successful fix", async () => {
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		expect(await runDoctor(options({ fix: true, quick: true }))).toBe(2);
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
		expect(io.logs.join(" ")).toContain("fixes: 1 applied");
	});

	test("fix exits 1 when remaining findings are not fixable", async () => {
		writeFileSync(join(dir, ".gitignore"), "node_modules\n.doctor/\n");
		expect(await runDoctor(options({ fix: true, quick: true }))).toBe(1);
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
	});

	test("fix exits 5 while the lock is held and leaves files untouched", async () => {
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(options({ fix: true, quick: true }))).toBe(5);
		expect(io.errors.join(" ")).toContain("concurrency lost");
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n");
	});

	test("read-only diagnose proceeds while the lock is held", async () => {
		makeHealthyProject();
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(options({ quick: true }))).toBe(0);
		expect(io.logs.join(" ")).toContain("0 findings");
		expect(io.errors.join(" ")).not.toContain("concurrency lost");
	});

	test("fix --dry-run proceeds while the lock is held and leaves files untouched", async () => {
		writeFileSync(join(dir, ".gitignore"), "node_modules\n");
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(options({ fix: true, dryRun: true, quick: true }))).toBe(0);
		expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules\n");
		expect(io.errors.join(" ")).not.toContain("concurrency lost");
	});

	test("robot-triage reports a summary, findings and a recommended command", async () => {
		expect(await runDoctor(options({ mode: "robot-triage", quick: true }))).toBe(1);
		const triage = lastJson<{
			summary: { total: number; fixable: number };
			findings: Finding[];
			actions_planned: string[];
			recommended_command: string;
			capabilities_url: string;
		}>();
		expect(triage.summary.total).toBe(triage.findings.length);
		expect(triage.summary.fixable).toBe(1);
		expect(triage.actions_planned).toEqual(["gitignore_doctor_missing"]);
		expect(triage.recommended_command).toContain("doctor --fix");
		expect(triage.capabilities_url).toBe("stepdown-rule doctor capabilities --json");
	});

	test("robot-triage recommends a plain command when there are no findings", async () => {
		makeHealthyProject();
		expect(await runDoctor(options({ mode: "robot-triage", quick: true }))).toBe(0);
		const triage = lastJson<{ recommended_command: string; summary: { total: number } }>();
		expect(triage.summary.total).toBe(0);
		expect(triage.recommended_command).toBe("stepdown-rule doctor");
	});

	test("only and quick are propagated to detection", async () => {
		expect(await runDoctor(options({ json: true, quick: true, only: ["vcs"] }))).toBe(1);
		const envelope = lastJson<{ findings: Finding[] }>();
		expect(envelope.findings.map((f) => f.fmId)).toEqual(["gitignore_doctor_missing"]);
		io.logs = [];
		expect(await runDoctor(options({ json: true, quick: true, only: ["unknown"] }))).toBe(0);
		expect(lastJson<{ findings: Finding[] }>().findings).toEqual([]);
	});
});
