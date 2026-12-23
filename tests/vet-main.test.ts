import { describe, expect, it } from "bun:test";
import { STEPS, main as runVet } from "../quality-gate/vet";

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
