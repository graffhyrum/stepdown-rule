import { describe, expect, test } from "bun:test";
import {
	captured,
	createRuns,
	detectCtx,
	doctorIo,
	doctorOptions,
	doctorTestDir,
	HANDLER_LOCK_PATH,
	installDoctorInProcessHooks,
	lastJson,
	makeHealthyProject,
	setMtime,
} from "../test-support/doctor-in-process.harness.test";

installDoctorInProcessHooks();

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { detectAll } from "../src/doctor/detectors";
import { runDoctor } from "../src/doctor/handler";
import { robotDocs } from "../src/doctor/support/docs";
import { ensureDir, sha256Buffer } from "../src/doctor/mutate/files";
import { createRun, listRuns } from "../src/doctor/support/run-store";
import type { Finding } from "../src/doctor/support/types";

describe("runDoctor", () => {
	test("health emits healthy for a clean project", async () => {
		makeHealthyProject();
		expect(await runDoctor(doctorOptions({ mode: "health" }))).toBe(0);
		expect(captured()).toContain("healthy");
		expect(doctorIo.logs).toEqual(["healthy"]);
	});

	test("health emits unhealthy when high-severity findings exist", async () => {
		expect(await runDoctor(doctorOptions({ mode: "health" }))).toBe(1);
		expect(doctorIo.logs.some((line) => line.startsWith("unhealthy:"))).toBe(true);
	});

	test("capabilities mode prints capabilities JSON", async () => {
		expect(await runDoctor(doctorOptions({ mode: "capabilities" }))).toBe(0);
		const caps = lastJson<{ tool: string; doctorContractVersion: number }>();
		expect(caps.tool).toBe("stepdown-rule");
		expect(caps.doctorContractVersion).toBe(1);
	});

	test("robot-docs mode writes the handbook to stdout", async () => {
		expect(await runDoctor(doctorOptions({ mode: "robot-docs" }))).toBe(0);
		expect(doctorIo.stdout.join("")).toBe(robotDocs());
		expect(doctorIo.logs).toEqual([]);
	});

	test("ls prints JSON rows with action counts and exit codes", async () => {
		expect(await runDoctor(doctorOptions({ mode: "ls" }))).toBe(0);
		expect(lastJson()).toEqual([]);
		const run = await createRun("ls-run");
		writeFileSync(run.actionsPath, `${JSON.stringify({ path: "x" })}\n`);
		writeFileSync(run.reportJsonPath, JSON.stringify({ exitCode: 2 }));
		doctorIo.logs = [];
		expect(await runDoctor(doctorOptions({ mode: "ls" }))).toBe(0);
		expect(lastJson()).toEqual([{ runId: "ls-run", actionCount: 1, exitCode: 2 }]);
		// a malformed report falls back to exit code 0
		writeFileSync(run.reportJsonPath, "not json");
		doctorIo.logs = [];
		expect(await runDoctor(doctorOptions({ mode: "ls" }))).toBe(0);
		expect(lastJson()).toEqual([{ runId: "ls-run", actionCount: 1, exitCode: 0 }]);
	});

	test("gc returns 64 when --before or --yes is missing", async () => {
		expect(await runDoctor(doctorOptions({ mode: "gc" }))).toBe(64);
		expect(doctorIo.errors.join(" ")).toContain("gc requires --before <date> and --yes");
		expect(await runDoctor(doctorOptions({ mode: "gc", gcBefore: "2999-01-01" }))).toBe(64);
	});

	test("gc returns 64 for an invalid date", async () => {
		expect(await runDoctor(doctorOptions({ mode: "gc", gcBefore: "garbage", gcYes: true }))).toBe(64);
		expect(doctorIo.errors.join(" ")).toContain("gc refused: missing or invalid args");
	});

	test("gc returns 5 while the lock is held", async () => {
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(doctorOptions({ mode: "gc", gcBefore: "2999-01-01", gcYes: true }))).toBe(5);
		expect(doctorIo.errors.join(" ")).toContain("concurrency lost");
	});

	test("gc prints removed runs and wouldRemove in dry-run", async () => {
		const runsDir = createRuns(["run-old"]);
		setMtime(join(runsDir, "run-old"), "2001-01-01T00:00:00Z");
		expect(
			await runDoctor(doctorOptions({ mode: "gc", gcBefore: "2020-01-01", gcYes: true, dryRun: true })),
		).toBe(0);
		expect(lastJson()).toEqual({ wouldRemove: ["run-old"] });
		expect(readdirSync(runsDir)).toEqual(["run-old"]);
		doctorIo.logs = [];
		expect(await runDoctor(doctorOptions({ mode: "gc", gcBefore: "2020-01-01", gcYes: true }))).toBe(0);
		expect(lastJson()).toEqual({ removed: ["run-old"] });
		expect(readdirSync(runsDir)).toEqual([]);
	});

	test("undo returns 66 for a missing run", async () => {
		expect(await runDoctor(doctorOptions({ mode: "undo", undo: "does-not-exist" }))).toBe(66);
		expect(doctorIo.errors.join(" ")).toContain("run not found: does-not-exist");
	});

	test("undo latest propagates an error when there are no runs", async () => {
		await expect(runDoctor(doctorOptions({ mode: "undo", undo: "latest" }))).rejects.toThrow(
			"no runs available",
		);
	});

	test("undo restores a target still holding the fix", async () => {
		makeHealthyProject();
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		expect(await runDoctor(doctorOptions({ fix: true, quick: true }))).toBe(0);
		const [runId] = await listRuns();
		expect(runId).toBeDefined();
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
		doctorIo.logs = [];
		expect(await runDoctor(doctorOptions({ mode: "undo", undo: "latest" }))).toBe(0);
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n");
		expect(doctorIo.logs.join(" ")).toContain(`undone run ${runId as string}`);
	});

	test("undo skips actions without a backup or whose target is unchanged", async () => {
		const run = await createRun("manual-undo");
		const untouched = join(doctorTestDir, "untouched.txt");
		writeFileSync(untouched, "original");
		writeFileSync(join(run.backupsDir, "untouched.txt"), "original");
		const missing = join(doctorTestDir, "missing-target.txt");
		writeFileSync(join(run.backupsDir, "missing-target.txt"), "");
		const rows = [
			{ path: join(doctorTestDir, "no-backup.txt"), beforeHash: "a", afterHash: "b" },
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
		expect(await runDoctor(doctorOptions({ mode: "undo", undo: "manual-undo" }))).toBe(0);
		expect(readFileSync(untouched, "utf8")).toBe("original");
	});

	test("undo refuses when the target was edited after the fix", async () => {
		makeHealthyProject();
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		await runDoctor(doctorOptions({ fix: true, quick: true }));
		const [runId] = await listRuns();
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n.doctor/\nmine\n");
		expect(await runDoctor(doctorOptions({ mode: "undo", undo: runId as string }))).toBe(4);
		expect(doctorIo.errors.join(" ")).toContain("changed after the fix");
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\nmine\n");
	});

	test("undo --dry-run prints the restore plan but changes nothing", async () => {
		makeHealthyProject();
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		await runDoctor(doctorOptions({ fix: true, quick: true }));
		const [runId] = await listRuns();
		doctorIo.logs = [];
		expect(await runDoctor(doctorOptions({ mode: "undo", undo: runId as string, dryRun: true }))).toBe(0);
		expect(doctorIo.logs.join(" ")).toContain("would restore");
		expect(doctorIo.logs.join(" ")).toContain("dry-run: nothing restored");
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
	});

	test("explain finds a known finding and returns 66 for an unknown id", async () => {
		const findings = await detectAll(detectCtx());
		const target = findings.find((f) => f.fmId === "node_modules_missing");
		expect(target).toBeDefined();
		const expectedId = target?.id ?? "";
		expect(await runDoctor(doctorOptions({ mode: "explain", explain: expectedId }))).toBe(0);
		expect(lastJson<{ id: string }>().id).toBe(expectedId);
		expect(await runDoctor(doctorOptions({ mode: "explain", explain: "nope" }))).toBe(66);
		expect(doctorIo.errors.join(" ")).toContain("finding not found: nope");
	});

	test("diagnose prints human output for a clean project and for findings", async () => {
		makeHealthyProject();
		expect(await runDoctor(doctorOptions({ quick: true }))).toBe(0);
		expect(doctorIo.logs.join(" ")).toContain("0 findings");
		const other = mkdtempSync(join(tmpdir(), "stepdown-doctor-other-"));
		try {
			process.chdir(other);
			doctorIo.logs = [];
			expect(await runDoctor(doctorOptions({ quick: true }))).toBe(1);
			const text = doctorIo.logs.join("\n");
			expect(text).toContain("[high] node_modules_missing-0");
			expect(text).toContain("hint:");
			expect(text).toContain("doctor run");
		} finally {
			process.chdir(doctorTestDir);
			rmSync(other, { recursive: true, force: true });
		}
	});

	test("diagnose --json and --robot emit a stable JSON envelope and write reports", async () => {
		expect(await runDoctor(doctorOptions({ json: true, quick: true }))).toBe(1);
		const envelope = lastJson<{ schemaVersion: number; runId: string; exitCode: number; findings: Finding[]; fixes: unknown[] }>();
		expect(envelope.schemaVersion).toBe(1);
		expect(envelope.exitCode).toBe(1);
		expect(envelope.findings.length).toBeGreaterThan(0);
		expect(envelope.fixes).toEqual([]);
		const runDir = resolve(".doctor", "runs", envelope.runId);
		await Bun.sleep(10);
		expect(JSON.parse(readFileSync(join(runDir, "report.json"), "utf8")).exitCode).toBe(1);
		expect(readFileSync(join(runDir, "report.md"), "utf8")).toContain(`# Doctor run ${envelope.runId}`);
		doctorIo.logs = [];
		expect(await runDoctor(doctorOptions({ robot: true, quick: true }))).toBe(1);
		expect(lastJson<{ schemaVersion: number }>().schemaVersion).toBe(1);
	});

	test("fix --dry-run exits 0 without changing files", async () => {
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		expect(await runDoctor(doctorOptions({ fix: true, dryRun: true, quick: true }))).toBe(0);
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n");
	});

	test("fix exits 2 when findings remain after a successful fix", async () => {
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		expect(await runDoctor(doctorOptions({ fix: true, quick: true }))).toBe(2);
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
		expect(doctorIo.logs.join(" ")).toContain("fixes: 1 applied");
	});

	test("fix exits 1 when remaining findings are not fixable", async () => {
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n.doctor/\n");
		expect(await runDoctor(doctorOptions({ fix: true, quick: true }))).toBe(1);
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
	});

	test("fix exits 5 while the lock is held and leaves files untouched", async () => {
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(doctorOptions({ fix: true, quick: true }))).toBe(5);
		expect(doctorIo.errors.join(" ")).toContain("concurrency lost");
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n");
	});

	test("read-only diagnose proceeds while the lock is held", async () => {
		makeHealthyProject();
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(doctorOptions({ quick: true }))).toBe(0);
		expect(doctorIo.logs.join(" ")).toContain("0 findings");
		expect(doctorIo.errors.join(" ")).not.toContain("concurrency lost");
	});

	test("fix --dry-run proceeds while the lock is held and leaves files untouched", async () => {
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		ensureDir(dirname(HANDLER_LOCK_PATH));
		writeFileSync(HANDLER_LOCK_PATH, String(process.pid));
		expect(await runDoctor(doctorOptions({ fix: true, dryRun: true, quick: true }))).toBe(0);
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n");
		expect(doctorIo.errors.join(" ")).not.toContain("concurrency lost");
	});

	test("robot-triage reports a summary, findings and a recommended command", async () => {
		expect(await runDoctor(doctorOptions({ mode: "robot-triage", quick: true }))).toBe(1);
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
		expect(await runDoctor(doctorOptions({ mode: "robot-triage", quick: true }))).toBe(0);
		const triage = lastJson<{ recommended_command: string; summary: { total: number } }>();
		expect(triage.summary.total).toBe(0);
		expect(triage.recommended_command).toBe("stepdown-rule doctor");
	});

	test("only and quick are propagated to detection", async () => {
		expect(await runDoctor(doctorOptions({ json: true, quick: true, only: ["vcs"] }))).toBe(1);
		const envelope = lastJson<{ findings: Finding[] }>();
		expect(envelope.findings.map((f) => f.fmId)).toEqual(["gitignore_doctor_missing"]);
		doctorIo.logs = [];
		expect(await runDoctor(doctorOptions({ json: true, quick: true, only: ["unknown"] }))).toBe(0);
		expect(lastJson<{ findings: Finding[] }>().findings).toEqual([]);
	});
});
