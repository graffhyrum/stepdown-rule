import { describe, expect, test } from "bun:test";
import { installDoctorInProcessHooks } from "../test-support/doctor-in-process.harness.test";

installDoctorInProcessHooks();
import { buildCapabilities, DOCTOR_CONTRACT_VERSION, SCHEMA_VERSION } from "../src/doctor/support/capabilities";
import { robotDocs } from "../src/doctor/support/docs";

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

