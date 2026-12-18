import { statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";
import packageJson from "../package.json";
import { main as runPreCommit } from "../git-hooks/pre-commit";
import { main as runPrePush } from "../git-hooks/pre-push";
import { main as installHooks } from "../git-hooks/setup";
import { appendMetric } from "../quality-gate/adapters/metrics";
import { stagedWithUnstagedEdits } from "../quality-gate/validate-staged";
import { STEPS, main as runVet } from "../quality-gate/vet";

describe("stagedWithUnstagedEdits", () => {
	it("lists a staged path that also has unstaged edits", () => {
		expect(stagedWithUnstagedEdits("MM src/a.ts\nAM src/b.ts\n")).toEqual(["src/a.ts", "src/b.ts"]);
		expect(stagedWithUnstagedEdits("MD src/gone.ts\n")).toEqual(["src/gone.ts"]);
		expect(stagedWithUnstagedEdits("RM old.ts -> new.ts\n")).toEqual(["new.ts"]);
		expect(stagedWithUnstagedEdits('RM "src/old name.ts" -> "src/new name.ts"\n')).toEqual([
			"src/new name.ts",
		]);
	});

	it("ignores staged-only, unstaged-only, untracked, and blank rows", () => {
		const porcelain = ["M  src/a.ts", " M src/b.ts", "?? src/c.ts", "D  src/d.ts", "R  old.ts -> new.ts", ""].join(
			"\n",
		);
		expect(stagedWithUnstagedEdits(porcelain)).toEqual([]);
		expect(stagedWithUnstagedEdits("")).toEqual([]);
	});
});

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
			{ failedStep: "rule-validator", marker: "rule-validator --files-from", code: 5, later: "" },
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
		expect(joined).toContain("rule-validator --files-from ");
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
		expect(calls.join("\n")).toContain("rule-validator --files-from");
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
		expect(calls.join("\n")).toContain("rule-validator --files-from");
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

describe("vet flags", () => {
	it("lists the 9 gates", () => {
		expect(STEPS.map((step) => step.label)).toEqual([
			"fmt",
			"audit",
			"typecheck",
			"lint",
			"test",
			"stepdown",
			"rule-validator",
			"crap4ts",
			"deslop",
		]);
	});

	it("prints help and does not run steps", async () => {
		let out = "";
		const code = await runVet({
			args: ["--help"],
			stdout: (text) => {
				out += text;
			},
			spawn: async () => {
				throw new Error("should not run");
			},
		});
		expect(code).toBe(0);
		expect(out).toContain("bun run vet [--quiet]");
		expect(out).toContain("9. deslop");
	});

	it("rejects an unknown argument", async () => {
		let err = "";
		let ran = false;
		const code = await runVet({
			args: ["--nope"],
			stderr: (text) => {
				err += text;
			},
			spawn: async () => {
				ran = true;
				return 0;
			},
		});
		expect(code).toBe(2);
		expect(ran).toBe(false);
		expect(err).toContain("unknown argument --nope");
	});

	it("runs every step quietly with no output on success", async () => {
		const seen: string[] = [];
		let err = "";
		const code = await runVet({
			args: ["--quiet"],
			stderr: (text) => {
				err += text;
			},
			spawn: async (argv) => {
				seen.push(argv.join(" "));
				return 0;
			},
		});
		expect(code).toBe(0);
		expect([...seen].sort()).toEqual(STEPS.map((step) => step.argv.join(" ")).sort());
		expect(err).toBe("");
	});

	it("starts independent checks concurrently", async () => {
		const started = new Set<string>();
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const code = await runVet({
			args: ["--quiet"],
			spawn: async (argv) => {
				const line = argv.join(" ");
				started.add(line);
				if (line === "bun run typecheck" || line === "bun lint --type-aware") await gate;
				if (
					started.has("bun run typecheck") &&
					started.has("bun lint --type-aware")
				)
					release();
				return 0;
			},
		});
		expect(code).toBe(0);
		expect(started.has("bun run typecheck")).toBe(true);
		expect(started.has("bun lint --type-aware")).toBe(true);
	});

	it("reports a prepare failure and skips the rest", async () => {
		const seen: string[] = [];
		let err = "";
		const code = await runVet({
			args: ["--quiet"],
			stderr: (text) => {
				err += text;
			},
			spawn: async (argv) => {
				seen.push(argv.join(" "));
				return argv[1] === "fmt" ? 4 : 0;
			},
		});
		expect(code).toBe(4);
		expect(seen).toEqual(["bun fmt --no-script --check"]);
		expect(err).toContain('step "fmt" failed (exit 4)');
		expect(err).toContain("FAILED at fmt");
		expect(err).toContain("8 checks skipped");
		expect(err).toContain("rule: Every tracked source and document matches bun fmt.");
		expect(err).toContain("rerun: bun quality-gate/vet.ts fmt");
	});

	it("keeps a dependent step from running after a concurrent failure", async () => {
		const seen: string[] = [];
		let err = "";
		let failTest!: () => void;
		const testGate = new Promise<void>((resolve) => {
			failTest = resolve;
		});
		const code = await runVet({
			args: ["--quiet"],
			stderr: (text) => {
				err += text;
			},
			spawn: async (argv) => {
				const line = argv.join(" ");
				seen.push(line);
				if (line === "bun run test:coverage") {
					await testGate;
					return 3;
				}
				if (line === "bun run deslop") failTest();
				return 0;
			},
		});
		expect(code).toBe(3);
		expect(seen.join("\n")).not.toContain("bun run crap4ts");
		expect(err).toContain('step "test" failed (exit 3)');
		expect(err).toContain("FAILED at test");
	});
});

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

describe("hook installation", () => {
	it("skips when .git is absent", async () => {
		const dir = await mkdtemp(join(tmpdir(), "hooks-missing-"));
		expect(installHooks(dir)).toBe(0);
		expect(statOrNull(join(dir, ".git"))).toBeNull();
		await rm(dir, { recursive: true, force: true });
	});

	it("points core.hooksPath at .githooks", async () => {
		const dir = await mkdtemp(join(tmpdir(), "hooks-repo-"));
		const init = Bun.spawnSync(["git", "init"], { cwd: dir, stdout: "pipe", stderr: "pipe" });
		expect(init.exitCode).toBe(0);
		expect(installHooks(dir)).toBe(0);
		const got = Bun.spawnSync(["git", "config", "--get", "core.hooksPath"], {
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(new TextDecoder().decode(got.stdout).trim()).toBe(".githooks");
		await rm(dir, { recursive: true, force: true });
	});
});

describe("quality gate wiring", () => {
	it("installs the stop hook, prepare script, and file-selector", async () => {
		const hooks = await Bun.file(".cursor/hooks.json").json();
		expect(hooks.hooks.stop[0].command).toBe("bun run vet --quiet");
		expect(packageJson.scripts.prepare).toBe("bun git-hooks/setup.ts");
		expect(packageJson.devDependencies["@graffhyrum/file-selector"]).toBeDefined();
		const ignore = await Bun.file(".gitignore").text();
		expect(ignore).toContain(".vet-metrics.jsonl");
		expect(await Bun.file(".github/workflows/ci.yml").exists()).toBe(false);
	});

	it("invokes the bun hook scripts and publishes from a clean-room workflow", async () => {
		const preCommit = await Bun.file(".githooks/pre-commit").text();
		const prePush = await Bun.file(".githooks/pre-push").text();
		const preMerge = await Bun.file(".githooks/pre-merge-commit").text();
		expect(preCommit).toContain("git-hooks/pre-commit.ts");
		expect(prePush).toContain('git-hooks/pre-push.ts", "pre-push"');
		expect(preMerge).toContain('git-hooks/pre-push.ts", "pre-merge-commit"');
		expect(statSync(".githooks/pre-commit").mode & 0o111).not.toBe(0);
		expect(statSync(".githooks/pre-push").mode & 0o111).not.toBe(0);
		expect(statSync(".githooks/pre-merge-commit").mode & 0o111).not.toBe(0);
		const publish = await Bun.file(".github/workflows/publish.yml").text();
		expect(publish).toContain("id-token: write");
		expect(publish).toContain("contents: write");
		expect(publish).toContain("actions/checkout@v6");
		expect(publish).toContain("persist-credentials: false");
		expect(publish).toContain("oven-sh/setup-bun@v2");
		expect(publish).toContain("bun-version: canary");
		expect(publish).toContain("actions/setup-node@v6");
		expect(publish).toContain('node-version: "26"');
		expect(publish).toContain("package-manager-cache: false");
		expect(publish).toContain("bun install --frozen-lockfile && bun run vet");
		expect(publish).toContain("npm publish --provenance --access public");
		expect(publish).toContain('gh release create "${GITHUB_REF_NAME}" --generate-notes');
		expect(publish).toContain("GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}");
	});
});

function clockOf(start: number, end: number): () => number {
	const times = [start, end];
	let index = 0;
	return () => {
		const value = times[index] ?? end;
		index += 1;
		return value;
	};
}

async function readMetric(path: string): Promise<Record<string, unknown>> {
	const line = (await Bun.file(path).text()).trim();
	return JSON.parse(line) as Record<string, unknown>;
}

function statOrNull(path: string): ReturnType<typeof statSync> | null {
	try {
		return statSync(path);
	} catch {
		return null;
	}
}
