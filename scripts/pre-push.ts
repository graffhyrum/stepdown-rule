#!/usr/bin/env bun
import { appendMetric, METRICS_PATH } from "./vet-metrics";

if (import.meta.main) {
	process.exit(await main());
}

export async function main(options: GateOptions = {}): Promise<number> {
	const hook = options.hook ?? (import.meta.main ? hookName(process.argv) : "pre-push");
	const spawn = options.spawn ?? spawnVet;
	const metricsPath = options.metricsPath ?? METRICS_PATH;
	const clock = options.clock ?? Date.now;
	const writeErr = options.stderr ?? ((text: string) => process.stderr.write(text));
	const started = clock();

	const exitCode = await runVet(spawn, writeErr);

	const finished = clock();

	await appendMetric(metricsPath, {
		timestamp: new Date(finished).toISOString(),
		hook,
		durationMs: finished - started,
		exitCode,
	});

	return exitCode;
}

async function runVet(
	spawn: (argv: readonly string[]) => Promise<number>,
	writeErr: (text: string) => void,
): Promise<number> {
	try {
		return await spawn(["bun", "run", "vet"]);
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);

		writeErr(`pre-push: ${text}\n`);

		return 1;
	}
}

function hookName(argv: readonly string[]): string {
	const name = argv[2];

	if (name === undefined || name.length === 0) return "pre-push";

	return name;
}

async function spawnVet(argv: readonly string[]): Promise<number> {
	const [command, ...rest] = argv;

	if (command === undefined) return 1;

	const bin = command === "bun" ? process.execPath : command;

	const proc = Bun.spawn([bin, ...rest], {
		stdout: "inherit",
		stderr: "inherit",
		stdin: "ignore",
	});

	return proc.exited;
}

type GateOptions = {
	readonly hook?: string;
	readonly spawn?: (argv: readonly string[]) => Promise<number>;
	readonly metricsPath?: string;
	readonly clock?: () => number;
	readonly stderr?: (text: string) => void;
};
