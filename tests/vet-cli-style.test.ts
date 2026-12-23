import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { validateStepGraph, type GateEvent, type GateStep } from "../quality-gate/policy/plan";
import { runGate } from "../quality-gate/run-gate";
import { createReporter } from "../quality-gate/adapters/reporter";
import { parseBunCommands, preflightBlock, STEPS, VET_ACTIVE_ENV } from "../quality-gate/vet";

describe("step graph", () => {
	test("accepts a valid prepare/concurrent plan", () => {
		expect(
			validateStepGraph([
				prepareStep("fmt"),
				concurrentStep("test"),
				concurrentStep("crap", ["test"]),
			]),
		).toEqual({
			ok: true,
		});
	});

	test("rejects empty ids, duplicates, self edges, cross-phase edges, and cycles", () => {
		expect(validateStepGraph([{ ...prepareStep("fmt"), id: "" }]).ok).toBe(false);
		expect(validateStepGraph([prepareStep("fmt"), prepareStep("fmt")]).ok).toBe(false);
		expect(validateStepGraph([concurrentStep("a", ["a"])]).ok).toBe(false);
		expect(validateStepGraph([prepareStep("fmt"), concurrentStep("a", ["fmt"])]).ok).toBe(false);
		expect(validateStepGraph([concurrentStep("a", ["b"]), concurrentStep("b", ["a"])]).ok).toBe(
			false,
		);
	});
});

describe("gate runner", () => {
	test("starts independent checks together and waits for after ids", async () => {
		const order: string[] = [];
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const slow: GateStep = {
			...concurrentStep("slow"),
			run: async () => {
				order.push("slow");
				await gate;
				return { kind: "passed" };
			},
		};
		const fast: GateStep = {
			...concurrentStep("fast"),
			run: async () => {
				order.push("fast");
				release();
				return { kind: "passed" };
			},
		};
		const tail: GateStep = {
			...concurrentStep("tail", ["slow", "fast"]),
			run: async () => {
				order.push("tail");
				return { kind: "passed" };
			},
		};
		const outcome = await runGate([slow, fast, tail]);
		expect(outcome.ok).toBe(true);
		expect(outcome.exitCode).toBe(0);
		expect(order).toEqual(["slow", "fast", "tail"]);
	});

	test("a failure cancels in-flight work, skips the tail, and keeps the exit code", async () => {
		const events: GateEvent[] = [];
		const failing: GateStep = {
			...concurrentStep("fail"),
			run: async () => ({ kind: "failed", exitCode: 7, stdout: "", stderr: "boom\n" }),
		};
		const inFlight: GateStep = {
			...concurrentStep("inflight"),
			run: async () => ({ kind: "cancelled", stdout: "", stderr: "" }),
		};
		const tail = concurrentStep("tail", ["fail", "inflight"]);
		const outcome = await runGate([failing, inFlight, tail], {
			onEvent: (event) => {
				events.push(event);
			},
		});
		expect(outcome.ok).toBe(false);
		expect(outcome.exitCode).toBe(7);
		expect(outcome.steps.find((step) => step.id === "tail")?.status).toBe("skipped");
		expect(outcome.steps.find((step) => step.id === "inflight")?.status).toBe("cancelled");
		expect(events.some((event) => event.type === "step:skipped" && event.id === "tail")).toBe(true);
		expect(events.at(-1)?.type).toBe("gate:finished");
	});

	test("a throwing observer cannot turn a failure into success", async () => {
		const failing: GateStep = {
			...concurrentStep("fail"),
			run: async () => ({ kind: "failed", exitCode: 5, stdout: "", stderr: "" }),
		};
		const tail = concurrentStep("tail", ["fail"]);
		const outcome = await runGate([failing, tail], {
			onEvent: () => {
				throw new Error("observer exploded");
			},
		});
		expect(outcome.ok).toBe(false);
		expect(outcome.exitCode).toBe(5);
		expect(outcome.steps.find((step) => step.id === "tail")?.status).toBe("skipped");
	});

	test("rejects a bad plan before any step starts", async () => {
		const events: GateEvent[] = [];
		const outcome = await runGate([concurrentStep("a", ["missing"])], {
			onEvent: (event) => {
				events.push(event);
			},
		});
		expect(outcome.ok ? "ok" : outcome.reason).toBe("invalid-plan");
		expect(events.some((event) => event.type === "step:started")).toBe(false);
	});
});

describe("reporter", () => {
	test("quiet mode emits nothing on success but reports failures on demand", () => {
		const chunks: string[] = [];
		const reporter = createReporter({
			mode: "quiet",
			stream: { write: (text) => chunks.push(text), isTTY: false },
		});
		reporter.onEvent({ type: "gate:started", steps: [summary("fmt"), summary("test")] });
		reporter.onEvent({ type: "step:finished", ...report("fmt", "passed", 4) });
		reporter.onEvent({ type: "gate:finished", outcome: okOutcome(2) });
		expect(chunks.join("")).toBe("");
		reporter.dispose();
	});

	test("stream mode writes plain lines with no ANSI", () => {
		const chunks: string[] = [];
		const reporter = createReporter({
			mode: "stream",
			stream: { write: (text) => chunks.push(text), isTTY: false },
		});
		reporter.onEvent({ type: "gate:started", steps: [summary("fmt")] });
		reporter.onEvent({ type: "step:finished", ...report("fmt", "passed", 12) });
		reporter.onEvent({ type: "gate:finished", outcome: okOutcome(1) });
		const output = chunks.join("");
		expect(output).toContain("vet: running 1 checks");
		expect(output).toContain("✓ fmt (12ms)");
		expect(output).toContain("vet: 1/1 checks passed");
		expect(output).not.toContain("\x1b[");
	});

	test("tty mode renders colored glyphs and a live header", () => {
		const chunks: string[] = [];
		const reporter = createReporter({
			mode: "tty",
			stream: { write: (text) => chunks.push(text), isTTY: true, columns: 80, rows: 40 },
			env: {},
			nowNs: () => 1_000_000,
		});
		reporter.onEvent({ type: "gate:started", steps: [summary("fmt")] });
		reporter.onEvent({ type: "step:finished", ...report("fmt", "passed", 5) });
		reporter.onEvent({ type: "gate:finished", outcome: okOutcome(1) });
		reporter.dispose();
		const output = chunks.join("");
		expect(output).toContain("\x1b[32m");
		expect(output).toContain("✓ fmt  5ms");
		expect(output).toContain("vet: 1/1 checks passed");
		expect(output).toContain("\x1b[?25h");
	});

	test("tty mode honors NO_COLOR and omits glyph color", () => {
		const chunks: string[] = [];
		const reporter = createReporter({
			mode: "tty",
			stream: { write: (text) => chunks.push(text), isTTY: true, columns: 80, rows: 40 },
			env: { NO_COLOR: "1" },
			nowNs: () => 1_000_000,
		});
		reporter.onEvent({ type: "gate:started", steps: [summary("fmt")] });
		reporter.onEvent({ type: "step:finished", ...report("fmt", "passed", 5) });
		reporter.onEvent({ type: "gate:finished", outcome: okOutcome(1) });
		reporter.dispose();
		const output = chunks.join("");
		expect(output).not.toContain("\x1b[32m");
		expect(output).toContain("✓ fmt  5ms");
		expect(output).toContain("vet: 1/1 checks passed");
	});

	test("failure output is bounded with an omission marker", () => {
		const chunks: string[] = [];
		const reporter = createReporter({
			mode: "stream",
			stream: { write: (text) => chunks.push(text), isTTY: false },
		});
		const stderr = `${"line\n".repeat(40)}TAIL_MARKER\n`;
		reporter.onEvent({ type: "gate:started", steps: [summary("test")] });
		reporter.onEvent({
			type: "gate:finished",
			outcome: {
				ok: false,
				reason: "step-failed",
				exitCode: 1,
				totalDurationMs: 10,
				steps: [{ ...report("test", "failed", 10) }],
				failures: [{ ...report("test", "failed", 10), exitCode: 1, stdout: "", stderr }],
			},
		});
		const output = chunks.join("");
		expect(output).toContain('step "test" failed (exit 1)');
		expect(output).toContain("lines omitted");
		expect(output).toContain("TAIL_MARKER");
	});
});

describe("vet safeguards", () => {
	test("preflight rejects a shadowed script and an unknown bun command", () => {
		const audit = STEPS.find((step) => step.label === "audit");
		if (audit === undefined) throw new Error("audit step missing from STEPS");
		const check = {
			...audit,
			argv: ["bun", "fmt", "--check"],
		};
		expect(preflightBlock([check], new Set(["fmt"]), new Set(["run"]))).toContain(
			"resolves to a package.json script",
		);
		expect(preflightBlock([check], new Set(), new Set(["run"]))).toContain("has no command");
	});

	test("recognizes bun built-ins from --help output", () => {
		const commands = parseBunCommands(
			"Commands:\n  run  x\n  fmt  x\n  audit  x\n  lint  x\n\nFlags:\n",
		);
		expect(commands.has("run")).toBe(true);
		expect(commands.has("Flags")).toBe(false);
		expect(preflightBlock(STEPS, new Set(["fmt"]), commands)).toBe(null);
	});

	test("refuses a recursive invocation", () => {
		const root = join(import.meta.dir, "..");
		const result = Bun.spawnSync([process.execPath, "quality-gate/vet.ts"], {
			cwd: root,
			env: { ...process.env, [VET_ACTIVE_ENV]: "test" },
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(result.exitCode).toBe(2);
		expect(new TextDecoder().decode(result.stderr)).toContain("recursive invocation");
	});
});

function prepareStep(id: string): GateStep {
	return { id, label: id, kind: "prepare", run: () => Promise.resolve({ kind: "passed" }) };
}

function concurrentStep(id: string, after: readonly string[] = []): GateStep {
	return {
		id,
		label: id,
		kind: "concurrent",
		after,
		run: () => Promise.resolve({ kind: "passed" }),
	};
}

function summary(id: string) {
	return { id, label: id, kind: "concurrent" } as const;
}

function okOutcome(stepCount: number) {
	return {
		ok: true as const,
		exitCode: 0 as const,
		totalDurationMs: 10,
		steps: Array.from({ length: stepCount }, (_, index) => report(`s${index}`, "passed", 5)),
	};
}

function report<S extends "passed" | "failed">(id: string, status: S, durationMs: number) {
	return { id, label: id, status, durationMs } as const;
}
