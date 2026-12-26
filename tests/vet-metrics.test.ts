import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";
import { appendMetric } from "../quality-gate/adapters/metrics";

describe("metrics log", () => {
	it("appends JSONL records", async () => {
		const dir = await mkdtemp(join(tmpdir(), "metrics-"));
		const path = join(dir, ".vet-metrics.jsonl");
		await appendMetric(path, {
			timestamp: "2026-12-11T00:00:00.000Z",
			hook: "pre-commit",
			durationMs: 3,
			fileCount: 1,
			exitCode: 0,
			failedStep: null,
		});
		await appendMetric(path, {
			timestamp: "2026-12-11T00:00:01.000Z",
			hook: "pre-push",
			durationMs: 9,
			exitCode: 0,
		});
		const lines = (await Bun.file(path).text()).trim().split("\n");
		expect(lines).toHaveLength(2);
		expect(JSON.parse(lines[0] ?? "{}").hook).toBe("pre-commit");
		expect(JSON.parse(lines[1] ?? "{}").hook).toBe("pre-push");
		await rm(dir, { recursive: true, force: true });
	});
});
