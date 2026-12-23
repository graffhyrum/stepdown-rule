import { describe, expect, test } from "bun:test";
import {
	createRuns,
	detectCtx,
	doctorTestDir,
	installDoctorInProcessHooks,
} from "../test-support/doctor-in-process.harness.test";
import { symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

installDoctorInProcessHooks();
import { detectAll } from "../src/doctor/detectors";
import { ensureDir } from "../src/doctor/mutate/files";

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
		expect(gitignore?.evidence).toBe(resolve(doctorTestDir, ".gitignore"));
		const nodeModules = findings.find((f) => f.fmId === "node_modules_missing");
		expect(nodeModules?.severity).toBe("high");
		expect(nodeModules?.fixable).toBe(false);
	});

	test("invalid .stepdownrc.json produces a config_invalid finding", async () => {
		writeFileSync(join(doctorTestDir, ".stepdownrc.json"), "{ not json");
		const findings = await detectAll(detectCtx());
		const config = findings.find((f) => f.fmId === "config_invalid");
		expect(config).toBeDefined();
		expect(config?.detail).toContain("Invalid JSON");
		expect(config?.evidence).toBe(resolve(doctorTestDir, ".stepdownrc.json"));
	});

	test("a valid config does not produce config_invalid", async () => {
		writeFileSync(join(doctorTestDir, ".stepdownrc.json"), "{}");
		const findings = await detectAll(detectCtx());
		expect(findings.map((f) => f.fmId)).not.toContain("config_invalid");
	});

	test("a schema-invalid config produces config_invalid with the validation detail", async () => {
		writeFileSync(join(doctorTestDir, ".stepdownrc.json"), JSON.stringify({ ignore: [42] }));
		const findings = await detectAll(detectCtx());
		const config = findings.find((f) => f.fmId === "config_invalid");
		expect(config?.detail).toContain("Config validation failed");
	});

	test("gitignore already containing .doctor/ suppresses the gitignore finding", async () => {
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n.doctor/\n");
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
		ensureDir(join(doctorTestDir, "src"));
		symlinkSync("does-not-exist.ts", join(doctorTestDir, "src", "broken.ts"));
		const findings = await detectAll(detectCtx({ quick: false }));
		const parse = findings.find((f) => f.fmId === "parse_error");
		expect(parse).toBeDefined();
		expect(parse?.evidence).toContain("broken.ts");
		expect(parse?.fixable).toBe(false);
	});

	test("valid .ts files are resolved and parsed without a parse_error", async () => {
		ensureDir(join(doctorTestDir, "src"));
		writeFileSync(join(doctorTestDir, "src", "ok.ts"), "export const ok = 1;\n");
		const findings = await detectAll(detectCtx({ quick: false }));
		expect(findings.map((f) => f.fmId)).not.toContain("parse_error");
		expect(findings.map((f) => f.fmId)).not.toContain("no_files_matched");
	});

	test("a glob that cannot be resolved produces file_resolution_error", async () => {
		writeFileSync(join(doctorTestDir, "file.txt"), "not a directory");
		const ctx = detectCtx({ quick: false, patterns: [join(doctorTestDir, "file.txt", "**", "*.ts")] });
		const findings = await detectAll(ctx);
		const error = findings.find((f) => f.fmId === "file_resolution_error");
		expect(error?.severity).toBe("high");
		expect(error?.detail).toContain("ENOTDIR");
		expect(findings.map((f) => f.fmId)).not.toContain("parse_error");
		expect(findings.map((f) => f.fmId)).not.toContain("no_files_matched");
	});

	test("full detection reports both unmatched files and parse errors from one scan", async () => {
		ensureDir(join(doctorTestDir, "src"));
		symlinkSync("does-not-exist.ts", join(doctorTestDir, "src", "broken.ts"));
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

