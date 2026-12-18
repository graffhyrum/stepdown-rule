#!/usr/bin/env bun
import { join } from "node:path";
import { appendMetric, METRICS_PATH } from "../quality-gate/adapters/metrics";
import { validateStaged, type Spawn, type SpawnMode } from "../quality-gate/validate-staged";

if (import.meta.main) {
	process.exit(await main());
}

export async function main(options: PreCommitOptions = {}) {
	const spawn = options.spawn ?? defaultSpawn;
	const metricsPath = options.metricsPath ?? METRICS_PATH;
	const clock = options.clock ?? Date.now;
	const writeOut = options.stdout ?? ((text: string) => process.stdout.write(text));
	const writeErr = options.stderr ?? ((text: string) => process.stderr.write(text));
	const started = clock();
	let exitCode = 1;
	let fileCount = 0;
	let failedStep: string | null = "unexpected";

	try {
		const outcome = await validateStaged(spawn);

		exitCode = outcome.exitCode;

		fileCount = outcome.fileCount;

		failedStep = outcome.failedStep;

		writeOut(outcome.stdout);

		writeErr(outcome.stderr);
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);

		writeErr(`pre-commit: ${text}\n`);

		exitCode = 1;

		failedStep = "unexpected";
	}

	const finished = clock();

	await appendMetric(metricsPath, {
		timestamp: new Date(finished).toISOString(),
		hook: "pre-commit",
		durationMs: finished - started,
		fileCount,
		exitCode,
		failedStep
	});

	return exitCode;
}

async function defaultSpawn(argv: readonly string[], mode: SpawnMode) {
	const proc = Bun.spawn(resolveArgv(argv), {
		stdout: mode === "inherit" ? "inherit" : "pipe",
		stderr: mode === "inherit" ? "inherit" : "pipe",
		stdin: "ignore"
	});

	if (mode === "inherit") {
		return { exitCode: await proc.exited, stdout: "", stderr: "" };
	}

	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited
	]);

	return { exitCode, stdout, stderr };
}

function resolveArgv(argv: readonly string[]) {
	const [command, ...rest] = argv;

	if (command === undefined) return [];

	if (command === "bun") return [process.execPath, ...rest];

	if (command === "file-selector" || command === "rule-validator") {
		return [join(import.meta.dir, "..", "node_modules", ".bin", command), ...rest];
	}

	return [...argv];
}

type PreCommitOptions = {
	readonly spawn?: Spawn;
	readonly metricsPath?: string;
	readonly clock?: () => number;
	readonly stdout?: (text: string) => void;
	readonly stderr?: (text: string) => void;
};
