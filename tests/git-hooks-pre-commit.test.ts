import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";
import { main as runPreCommit } from "../git-hooks/pre-commit";
import { clockOf, readMetric } from "../test-support/quality-gate.harness.test";

describe("pre-commit", () => {
	it("fails fast on partial staging and skips the selector", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		const calls: string[] = [];
		let err = "";
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			clock: clockOf(1_700_000_000_000, 1_700_000_000_040),
			stderr: (text) => {
				err += text;
			},
			spawn: async (argv) => {
				calls.push(argv.join(" "));
				return { exitCode: 0, stdout: "MM src/a.ts\n", stderr: "" };
			},
		});
		expect(code).toBe(1);
		expect(calls).toEqual(["git status --porcelain=v1"]);
		expect(err).toContain("src/a.ts");
		expect(err).toContain("Stage or stash those edits");
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(Object.keys(row)).toEqual([
			"timestamp",
			"hook",
			"durationMs",
			"fileCount",
			"exitCode",
			"failedStep",
		]);
		expect(row).toEqual({
			timestamp: "2023-11-14T22:13:20.040Z",
			hook: "pre-commit",
			durationMs: 40,
			fileCount: 0,
			exitCode: 1,
			failedStep: "partial-stage",
		});
		await rm(dir, { recursive: true, force: true });
	});

	it("exits 0 when the selector returns no paths", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		const calls: string[] = [];
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			clock: clockOf(1_700_000_000_000, 1_700_000_000_000),
			spawn: async (argv) => {
				calls.push(argv.join(" "));
				if (argv[0] === "git") return { exitCode: 0, stdout: "M  README.md\n", stderr: "" };
				if (argv[0] === "file-selector") return { exitCode: 0, stdout: "", stderr: "" };
				return { exitCode: 9, stdout: "", stderr: "should not run" };
			},
		});
		expect(code).toBe(0);
		expect(calls).toEqual(["git status --porcelain=v1", "file-selector --staged"]);
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(row.fileCount).toBe(0);
		expect(row.failedStep).toBeNull();
		expect(row.exitCode).toBe(0);
		await rm(dir, { recursive: true, force: true });
	});

	it("records the selector failure and forwards its stderr", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		let err = "";
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			stderr: (text) => {
				err += text;
			},
			spawn: async (argv) => {
				if (argv[0] === "git") return { exitCode: 0, stdout: "", stderr: "" };
				return { exitCode: 2, stdout: "", stderr: "file-selector: not a repository\n" };
			},
		});
		expect(code).toBe(2);
		expect(err).toContain("file-selector: not a repository");
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(row.failedStep).toBe("file-selector");
		expect(row.exitCode).toBe(2);
		await rm(dir, { recursive: true, force: true });
	});

	it("stops at the first failing file-scoped gate", async () => {
		const gates = [
			{ failedStep: "fmt", marker: "fmt --no-script --check", code: 2, later: "lint --type-aware" },
			{ failedStep: "lint", marker: "lint --type-aware", code: 3, later: "src/cli.ts" },
			{ failedStep: "stepdown", marker: "src/cli.ts analyze", code: 4, later: "rule-validator" },
			{ failedStep: "rule-validator", marker: "bun lint --no-script", code: 5, later: "" },
		];
		for (const gate of gates) {
			const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
			const calls: string[] = [];
			const code = await runPreCommit({
				metricsPath: join(dir, "metrics.jsonl"),
				spawn: async (argv) => {
					const line = argv.join(" ");
					calls.push(line);
					if (argv[0] === "git") return { exitCode: 0, stdout: "", stderr: "" };
					if (argv[0] === "file-selector") return { exitCode: 0, stdout: "src/a.ts\n", stderr: "" };
					if (line.includes(gate.marker)) return { exitCode: gate.code, stdout: "", stderr: "" };
					return { exitCode: 0, stdout: "", stderr: "" };
				},
			});
			expect(code, gate.failedStep).toBe(gate.code);
			expect(calls.join("\n"), gate.failedStep).toContain(gate.marker);
			if (gate.later.length > 0) expect(calls.join("\n"), gate.failedStep).not.toContain(gate.later);
			const row = await readMetric(join(dir, "metrics.jsonl"));
			expect(row.failedStep, gate.failedStep).toBe(gate.failedStep);
			expect(row.fileCount, gate.failedStep).toBe(1);
			await rm(dir, { recursive: true, force: true });
		}
	});

	it("checks fmt, type-aware lint, the local CLI, and rule-validator", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		const calls: string[] = [];
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			spawn: async (argv) => {
				calls.push(argv.join(" "));
				if (argv[0] === "git") return { exitCode: 0, stdout: "", stderr: "" };
				if (argv[0] === "file-selector") {
					return { exitCode: 0, stdout: "src/a.ts\nREADME.md\n", stderr: "" };
				}
				return { exitCode: 0, stdout: "", stderr: "" };
			},
		});
		expect(code).toBe(0);
		const joined = calls.join("\n");
		expect(joined).toContain("bun fmt --no-script --check --no-error-on-unmatched-pattern src/a.ts README.md");
		expect(joined).toContain(
			"bun lint --type-aware --no-error-on-unmatched-pattern src/a.ts",
		);
		expect(joined).not.toContain("lint --type-aware src/a.ts README.md");
		expect(joined).toContain("bun src/cli.ts analyze --files-from ");
		expect(joined).toContain("bun lint --no-script --no-error-on-unmatched-pattern src/a.ts");
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(row).toMatchObject({ hook: "pre-commit", fileCount: 2, exitCode: 0, failedStep: null });
		await rm(dir, { recursive: true, force: true });
	});

	it("exempts the violation fixture corpus from the stepdown gate", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		const calls: string[] = [];
		let stepdownList = "";
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			spawn: async (argv) => {
				const line = argv.join(" ");
				calls.push(line);
				if (argv[0] === "git") return { exitCode: 0, stdout: "", stderr: "" };
				if (argv[0] === "file-selector") {
					return { exitCode: 0, stdout: "fixtures/bad.ts\nsrc/a.ts\n", stderr: "" };
				}
				if (line.includes("src/cli.ts analyze")) {
					stepdownList = await Bun.file(argv[argv.length - 1] ?? "").text();
				}
				return { exitCode: 0, stdout: "", stderr: "" };
			},
		});
		expect(code).toBe(0);
		expect(stepdownList).toBe("src/a.ts\n");
		expect(calls.join("\n")).toContain("bun lint --no-script --no-error-on-unmatched-pattern fixtures/bad.ts");
		await rm(dir, { recursive: true, force: true });
	});

	it("skips the stepdown gate when only fixtures are staged", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		const calls: string[] = [];
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			spawn: async (argv) => {
				calls.push(argv.join(" "));
				if (argv[0] === "git") return { exitCode: 0, stdout: "", stderr: "" };
				if (argv[0] === "file-selector") {
					return { exitCode: 0, stdout: "fixtures/bad.ts\n", stderr: "" };
				}
				return { exitCode: 0, stdout: "", stderr: "" };
			},
		});
		expect(code).toBe(0);
		expect(calls.join("\n")).not.toContain("src/cli.ts analyze");
		expect(calls.join("\n")).toContain("bun lint --no-script --no-error-on-unmatched-pattern fixtures/bad.ts");
		await rm(dir, { recursive: true, force: true });
	});

	it("formats non-source paths and skips the source gates", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		const calls: string[] = [];
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			spawn: async (argv) => {
				calls.push(argv.join(" "));
				if (argv[0] === "git") return { exitCode: 0, stdout: "", stderr: "" };
				if (argv[0] === "file-selector") return { exitCode: 0, stdout: "README.md\n", stderr: "" };
				return { exitCode: 0, stdout: "", stderr: "" };
			},
		});
		expect(code).toBe(0);
		expect(calls.join("\n")).toContain("fmt --no-script --check");
		expect(calls.join("\n")).not.toContain("lint --type-aware");
		await rm(dir, { recursive: true, force: true });
	});

	it("records an unexpected throw", async () => {
		const dir = await mkdtemp(join(tmpdir(), "pre-commit-"));
		let err = "";
		const code = await runPreCommit({
			metricsPath: join(dir, "metrics.jsonl"),
			stderr: (text) => {
				err += text;
			},
			spawn: async () => {
				throw new Error("git exploded");
			},
		});
		expect(code).toBe(1);
		expect(err).toContain("git exploded");
		const row = await readMetric(join(dir, "metrics.jsonl"));
		expect(row.failedStep).toBe("unexpected");
		await rm(dir, { recursive: true, force: true });
	});
});
