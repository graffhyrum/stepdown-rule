#!/usr/bin/env bun
import packageJson from "../package.json";
import { runCommandStep } from "./adapters/process-capture";
import { createReporter } from "./adapters/reporter";
import { signalExitCode } from "./policy/exit-status";
import type { GateStep } from "./policy/plan";
import type { FailedStep } from "./policy/step-report";
import type { StepOutcome } from "./policy/step-result";
import { runGate } from "./run-gate";

export const VET_ACTIVE_ENV = "VET_ACTIVE_STEP";

export const STEPS: readonly VetCheck[] = [
	{
		label: "fmt",
		argv: ["bun", "fmt", "--no-script", "--check"],
		rule: "Every tracked source and document matches bun fmt.",
		fix: "Run `bun fmt --no-script` to format the tree, then rerun vet.",
		kind: "prepare",
		after: []
	},
	{
		label: "audit",
		argv: ["bun", "audit"],
		rule: "Installed dependencies have no known vulnerabilities.",
		fix: "Upgrade or patch the flagged dependencies in package.json.",
		kind: "concurrent",
		after: []
	},
	{
		label: "typecheck",
		argv: ["bun", "run", "typecheck"],
		rule: "TypeScript sources pass `bun check -p tsconfig.check.json`.",
		fix: "Correct the type errors reported for the listed files.",
		kind: "concurrent",
		after: []
	},
	{
		label: "lint",
		argv: ["bun", "lint", "--type-aware"],
		rule: "Type-aware lint passes with zero warnings.",
		fix: "Correct the lint findings reported for the listed files.",
		kind: "concurrent",
		after: []
	},
	{
		label: "test",
		argv: ["bun", "run", "test:coverage"],
		rule: "All tests pass with coverage enabled.",
		fix: "Fix the failing assertion or test setup, then rerun that test.",
		kind: "concurrent",
		after: []
	},
	{
		label: "stepdown",
		argv: ["bun", "run", "stepdown"],
		rule: "src, quality-gate, git-hooks, mutation-testing, distribution, tests, and test-support obey the stepdown rule.",
		fix: "Reorder functions so callers appear above callees.",
		kind: "concurrent",
		after: []
	},
	{
		label: "rule-validator",
		argv: ["bun", "run", "rule-validator"],
		rule: "Sources pass @graffhyrum/rule-validator oxlint rules.",
		fix: "Correct the reported rule violations.",
		kind: "concurrent",
		after: []
	},
	{
		label: "crap4ts",
		argv: ["bun", "run", "crap4ts"],
		rule: "No source file exceeds the CRAP threshold from coverage.",
		fix: "Add tests or simplify the reported function.",
		kind: "concurrent",
		after: ["test"]
	},
	{
		label: "deslop",
		argv: ["bun", "run", "deslop"],
		rule: "No AI slop patterns remain in source.",
		fix: "Rewrite the flagged prose or code.",
		kind: "concurrent",
		after: []
	}
];

const PACKAGE_SCRIPTS: ReadonlySet<string> = new Set(Object.keys(packageJson.scripts));

type VetCheck = {
	readonly label: string;
	readonly argv: readonly string[];
	readonly rule: string;
	readonly fix: string;
	readonly kind: "prepare" | "concurrent";
	readonly after: readonly string[];
};

type VetSpawnResult = number | StepOutcome;

type VetSpawn = (
	argv: readonly string[],
	signal: AbortSignal,
	label: string
) => VetSpawnResult | Promise<VetSpawnResult>;

type VetOptions = {
	readonly args?: readonly string[];
	readonly spawn?: VetSpawn;
	readonly stdout?: (text: string) => void;
	readonly stderr?: (text: string) => void;
	readonly scripts?: ReadonlySet<string>;
	readonly commands?: ReadonlySet<string>;
};

if (import.meta.main) {
	const recursive = recursiveInvocationMessage(process.env[VET_ACTIVE_ENV], process.argv.slice(2));

	if (recursive !== null) {
		process.stderr.write(recursive);

		process.exit(2);
	}

	process.exitCode = await main({ commands: installedBunCommands() });
}

export function recursiveInvocationMessage(active: string | undefined, args: readonly string[]) {
	if (active === undefined || active.length === 0) return null;

	return `vet: recursive invocation inside "${active}" (args: ${
		args.join(" ") || "(none)"
	}). Check package.json scripts shadowing a bun or bunx subcommand.\n`;
}

export async function main(options: VetOptions = {}) {
	const args = options.args ?? (import.meta.main ? process.argv.slice(2) : []);
	const writeOut = options.stdout ?? ((text: string) => process.stdout.write(text));
	const writeErr = options.stderr ?? ((text: string) => process.stderr.write(text));
	const parsed = parseArgs(args);

	if (!parsed.ok) {
		writeErr(`vet: ${parsed.message}\n`);

		writeErr("vet: run with --help for usage\n");

		return 2;
	}

	if (parsed.help) {
		writeOut(helpText());

		return 0;
	}

	const blocked = preflightBlock(
		STEPS,
		options.scripts ?? PACKAGE_SCRIPTS,
		options.commands ?? installedBunCommands()
	);

	if (blocked !== null) {
		writeErr(`${blocked}\n`);

		return 1;
	}

	const reporter = createReporter({
		mode: parsed.quiet ? "quiet" : "auto",
		stream: makeStreamTarget(writeErr, options.stderr === undefined),
		stdout: { write: writeOut }
	});

	const controller = new AbortController();
	const signals = attachOsSignals(controller);

	try {
		const outcome = await runGate(toGateSteps(STEPS, options.spawn ?? defaultSpawn), {
			signal: controller.signal,
			onEvent: reporter.onEvent
		});

		if (!outcome.ok) reportFailures(outcome.failures, writeErr);

		return signals.terminationCode() ?? outcome.exitCode;
	} finally {
		signals.detach();

		reporter.dispose();
	}
}

function parseArgs(args: readonly string[]) {
	let help = false;
	let quiet = false;

	for (const arg of args) {
		if (arg === "--help" || arg === "-h") {
			help = true;

			continue;
		}

		if (arg === "--quiet") {
			quiet = true;

			continue;
		}

		return { ok: false, message: `unknown argument ${arg}` };
	}

	return { ok: true, help, quiet };
}

function helpText() {
	const lines = [
		"vet — check-only 9-step quality gate",
		"",
		"Usage:",
		"  bun run vet [--quiet]",
		"  bun run vet --help",
		"",
		"Steps, in order:",
		...STEPS.map((step, index) => `  ${index + 1}. ${step.label}`),
		"",
		"--quiet suppresses the per-step progress lines.",
		""
	];

	return `${lines.join("\n")}\n`;
}

export function preflightBlock(
	steps: readonly VetCheck[],
	scripts: ReadonlySet<string>,
	commands: ReadonlySet<string>
) {
	const lines: string[] = [];

	for (const step of steps) {
		const [binary, subcommand] = step.argv;

		if (binary !== "bun" || subcommand === undefined) continue;

		if (scripts.has(subcommand) && !commands.has(subcommand)) {
			lines.push(
				`vet: "${subcommand}" in ${step.label} resolves to a package.json script, not a bun built-in; use "bun run ${subcommand}"`
			);
		} else if (!scripts.has(subcommand) && !commands.has(subcommand)) {
			lines.push(
				`vet: bun has no command "${subcommand}" for ${step.label}; fix quality-gate/vet.ts`
			);
		}
	}

	return lines.length === 0 ? null : lines.join("\n");
}

function installedBunCommands() {
	const help = Bun.spawnSync([process.execPath, "--help"], {
		stdout: "pipe",
		stderr: "pipe"
	});

	return parseBunCommands(new TextDecoder().decode(help.stdout));
}

export function parseBunCommands(help: string) {
	const commands = new Set<string>();
	let inCommands = false;

	for (const line of help.split("\n")) {
		if (/^Commands:\s*$/.test(line)) {
			inCommands = true;

			continue;
		}

		if (inCommands && /^[A-Z][A-Za-z ]*:\s*$/.test(line)) break;

		if (!inCommands) continue;

		const match = line.match(/^ {2}([a-z][a-z0-9-]*)\b/);

		if (match?.[1]) commands.add(match[1]);
	}

	return commands;
}

function makeStreamTarget(write: (text: string) => void, native: boolean) {
	if (!native) return { write };

	return {
		write,
		isTTY: process.stderr.isTTY,
		columns: process.stderr.columns,
		rows: process.stderr.rows
	};
}

function toGateSteps(steps: readonly VetCheck[], spawn: VetSpawn) {
	return steps.map((step) => {
		const common = {
			id: step.label,
			label: step.label,
			run: (signal: AbortSignal) => runCheck(step, signal, spawn)
		};

		if (step.kind === "prepare") return { kind: "prepare", ...common } satisfies GateStep;

		return { kind: "concurrent", after: step.after, ...common } satisfies GateStep;
	});
}

async function runCheck(step: VetCheck, signal: AbortSignal, spawn: VetSpawn) {
	if (signal.aborted) return { kind: "cancelled", stdout: "", stderr: "" } satisfies StepOutcome;

	return toOutcome(await spawn([...step.argv], signal, step.label));
}

function toOutcome(result: VetSpawnResult) {
	if (typeof result === "number") {
		return result === 0
			? ({ kind: "passed" } satisfies StepOutcome)
			: ({ kind: "failed", exitCode: result, stdout: "", stderr: "" } satisfies StepOutcome);
	}

	return result;
}

async function defaultSpawn(argv: readonly string[], signal: AbortSignal, label: string) {
	return runCommandStep(argv, { signal, env: { [VET_ACTIVE_ENV]: label } });
}

function reportFailures(failures: readonly FailedStep[], log: (text: string) => void) {
	for (const failure of failures) {
		const check = STEPS.find((step) => step.label === failure.id);

		if (check === undefined) continue;

		log(`vet: FAILED at ${check.label} (exit ${failure.exitCode})\n`);

		log(`  rule: ${check.rule}\n`);

		log(`  command: ${check.argv.join(" ")}\n`);

		log("  files: selected by this check\n");

		log(`  fix: ${check.fix}\n`);

		log(`  rerun: bun quality-gate/vet.ts ${check.label}\n`);
	}
}

function attachOsSignals(controller: AbortController) {
	let code: number | undefined;

	const onSignal = (signal: "SIGINT" | "SIGTERM") => () => {
		if (code !== undefined) return;

		code = signalExitCode(signal);

		controller.abort();
	};

	const onSigint = onSignal("SIGINT");
	const onSigterm = onSignal("SIGTERM");

	process.on("SIGINT", onSigint);

	process.on("SIGTERM", onSigterm);

	return {
		detach: () => {
			process.off("SIGINT", onSigint);

			process.off("SIGTERM", onSigterm);
		},
		terminationCode: () => code
	};
}
