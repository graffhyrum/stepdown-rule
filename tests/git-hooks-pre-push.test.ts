import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";
import { main as runPrePush } from "../git-hooks/pre-push";
import { clockOf, readMetric } from "../test-support/quality-gate.harness.test";

describe("pre-push", () => {
	it("runs vet and records the hook name", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-push-"));
		const calls: string[] = [];
		const code = await runPrePush({
			hook: "pre-merge-commit",
			metricsPath: join(dir, "metrics.jsonl"),
			clock: clockOf(1_700_000_000_000, 1_700_000_000_125),
			spawn: async (argv) => {
				calls.push(argv.join(" "));
				return 0;
			},
		});
		expect(code).toBe(0);
		expect(calls).toEqual(["bun run vet"]);
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(Object.keys(row)).toEqual(["timestamp", "hook", "durationMs", "exitCode"]);
		expect(row).toEqual({
			timestamp: "2023-11-14T22:13:20.125Z",
			hook: "pre-merge-commit",
			durationMs: 125,
			exitCode: 0,
		});
		await rm(dir, { recursive: true, force: true });
	});

	it("keeps a non-zero vet exit code", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-push-"));
		const code = await runPrePush({
			hook: "pre-push",
			metricsPath: join(dir, "metrics.jsonl"),
			spawn: async () => 7,
		});
		expect(code).toBe(7);
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(row.exitCode).toBe(7);
		expect(row.hook).toBe("pre-push");
		await rm(dir, { recursive: true, force: true });
	});

	it("records a thrown vet launch as exit 1", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-push-"));
		let err = "";
		const code = await runPrePush({
			metricsPath: join(dir, "metrics.jsonl"),
			stderr: (text) => {
				err += text;
			},
			spawn: async () => {
				throw new Error("vet missing");
			},
		});
		expect(code).toBe(1);
		expect(err).toContain("vet missing");
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(row.hook).toBe("pre-push");
		expect(row.exitCode).toBe(1);
		await rm(dir, { recursive: true, force: true });
	});
});
