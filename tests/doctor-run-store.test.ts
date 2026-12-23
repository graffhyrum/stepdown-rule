import { describe, expect, setSystemTime, test } from "bun:test";
import {
	createRuns,
	installDoctorInProcessHooks,
	setMtime,
} from "../test-support/doctor-in-process.harness.test";

installDoctorInProcessHooks();
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readlinkSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { computeRunId, createRun, listRuns, readActions } from "../src/doctor/support/run-store";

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

