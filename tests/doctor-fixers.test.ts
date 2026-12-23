import { describe, expect, test } from "bun:test";
import {
	doctorTestDir,
	installDoctorInProcessHooks,
	makeFinding,
	makeMutateCtx,
} from "../test-support/doctor-in-process.harness.test";

installDoctorInProcessHooks();
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { applyFixes } from "../src/doctor/fixers";
import { sha256Buffer } from "../src/doctor/mutate/files";
describe("applyFixes", () => {
	test("non-fixable findings are skipped with a reason", async () => {
		const ctx = await makeMutateCtx();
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
		const ctx = await makeMutateCtx();
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		const outcomes = await applyFixes(ctx, [makeFinding("git-0", "gitignore_doctor_missing", true)], true);
		expect(outcomes[0]?.skipped).toBe(true);
		expect(outcomes[0]?.reason).toContain("dry-run: would append .doctor/");
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n");
	});

	test("a real fix appends .doctor/ and records backup + hashes", async () => {
		const ctx = await makeMutateCtx();
		writeFileSync(join(doctorTestDir, ".gitignore"), "node_modules\n");
		const outcomes = await applyFixes(ctx, [makeFinding("git-0", "gitignore_doctor_missing", true)], false);
		expect(outcomes[0]?.fixed).toBe(true);
		expect(outcomes[0]?.skipped).toBe(false);
		expect(readFileSync(join(doctorTestDir, ".gitignore"), "utf8")).toBe("node_modules\n.doctor/\n");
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
		expect(record.path).toBe(resolve(doctorTestDir, ".gitignore"));
		expect(record.runId).toBe(ctx.runId);
		expect(record.beforeHash).toBe(sha256Buffer(Buffer.from("node_modules\n")));
		expect(record.afterHash).toBe(sha256Buffer(Buffer.from("node_modules\n.doctor/\n")));
		expect(outcomes[0]?.action?.afterHash).toBe(record.afterHash);
	});

	test("stale_runs and unknown fixable ids are skipped with hints", async () => {
		const ctx = await makeMutateCtx();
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

