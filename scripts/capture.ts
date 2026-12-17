import { join } from "node:path";
import { EXIT_CODES, type InterruptSignal } from "./exit-status";
import { startStreamCapture } from "./stream-capture";
import type { StepOutcome } from "./step-result";

export type CaptureOptions = {
	readonly cwd?: string;
	readonly signal?: AbortSignal;
	readonly interruptSignal?: InterruptSignal;
	readonly killTimeoutMs?: number | null;
	readonly env?: Record<string, string | undefined>;
};

const ROOT = join(import.meta.dir, "..");
const ABORT_DRAIN_TIMEOUT_MS = 250;
const DEFAULT_KILL_TIMEOUT_MS = 3000;

type SpawnResult =
	| { readonly ok: true; readonly proc: ReturnType<typeof Bun.spawn> }
	| { readonly ok: false; readonly outcome: StepOutcome };

type ProcessOutput =
	| { readonly ok: true; readonly stdout: string; readonly stderr: string }
	| {
			readonly ok: false;
			readonly stdout: string;
			readonly stderr: string;
			readonly error: unknown;
	  };

type AbortWatch = {
	readonly wasAborted: () => boolean;
	readonly dispose: () => void;
};

export function runCommandStep(
	argv: readonly string[],
	options: CaptureOptions = {},
): Promise<StepOutcome> {
	if (options.signal?.aborted)
		return Promise.resolve({ kind: "cancelled", stdout: "", stderr: "" });

	const spawned = spawnCommand(argv, options);

	if (spawned.ok) return captureProcess(spawned.proc, options);

	return Promise.resolve(spawned.outcome);
}

function spawnCommand(argv: readonly string[], options: CaptureOptions): SpawnResult {
	try {
		const proc = Bun.spawn([...argv], {
			cwd: options.cwd ?? ROOT,
			stdout: "pipe",
			stderr: "pipe",
			detached: true,
			env: buildSpawnEnv(options.env),
		});

		return { ok: true, proc };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);

		return {
			ok: false,
			outcome: {
				kind: "failed",
				exitCode: EXIT_CODES.spawnError,
				stdout: "",
				stderr: `${message}\n`,
				spawnError: message,
			},
		};
	}
}

async function captureProcess(
	proc: ReturnType<typeof Bun.spawn>,
	options: CaptureOptions,
): Promise<StepOutcome> {
	const abortWatch = watchAbort(proc, options);
	const stdoutCapture = startStreamCapture(proc.stdout);
	const stderrCapture = startStreamCapture(proc.stderr);

	try {
		const exitCode = await proc.exited;

		const aborted = abortWatch.wasAborted();

		abortWatch.dispose();

		const output = await collectOutput(stdoutCapture, stderrCapture, aborted);

		return processOutcome(exitCode, output, aborted);
	} finally {
		abortWatch.dispose();
	}
}

function watchAbort(proc: ReturnType<typeof Bun.spawn>, options: CaptureOptions): AbortWatch {
	const signal = options.signal;
	const interruptSignal = options.interruptSignal ?? "SIGTERM";

	const killTimeoutMs =
		options.killTimeoutMs === undefined ? DEFAULT_KILL_TIMEOUT_MS : options.killTimeoutMs;

	let aborted = false;
	let killTimer: ReturnType<typeof setTimeout> | undefined;

	const onAbort = () => {
		aborted = true;

		signalProcessGroup(proc, interruptSignal);

		if (killTimeoutMs !== null)
			killTimer = setTimeout(() => signalProcessGroup(proc, "SIGKILL"), killTimeoutMs);
	};

	if (signal?.aborted) onAbort();
	else signal?.addEventListener("abort", onAbort, { once: true });

	return {
		wasAborted: () => aborted,
		dispose: () => {
			if (killTimer !== undefined) clearTimeout(killTimer);

			signal?.removeEventListener("abort", onAbort);
		},
	};
}

async function collectOutput(
	stdoutCapture: ReturnType<typeof startStreamCapture>,
	stderrCapture: ReturnType<typeof startStreamCapture>,
	aborted: boolean,
): Promise<ProcessOutput> {
	const timeout = aborted ? ABORT_DRAIN_TIMEOUT_MS : null;

	const [stdout, stderr] = await Promise.all([
		stdoutCapture.wait(timeout),
		stderrCapture.wait(timeout),
	]);

	if (aborted) return { ok: true, stdout: stdout.text, stderr: stderr.text };

	if (stdout.ok) {
		if (stderr.ok) return { ok: true, stdout: stdout.text, stderr: stderr.text };

		return { ok: false, stdout: stdout.text, stderr: stderr.text, error: stderr.error };
	}

	return { ok: false, stdout: stdout.text, stderr: stderr.text, error: stdout.error };
}

function processOutcome(exitCode: number, output: ProcessOutput, aborted: boolean): StepOutcome {
	if (aborted) return { kind: "cancelled", stdout: output.stdout, stderr: output.stderr };

	if (!output.ok) {
		const message = output.error instanceof Error ? output.error.message : String(output.error);

		return {
			kind: "failed",
			exitCode: EXIT_CODES.unexpectedError,
			stdout: output.stdout,
			stderr: `${message}\n`,
		};
	}

	if (exitCode === 0) return { kind: "passed" };

	return { kind: "failed", exitCode, stdout: output.stdout, stderr: output.stderr };
}

function signalProcessGroup(
	proc: ReturnType<typeof Bun.spawn>,
	signal: InterruptSignal | "SIGKILL",
): void {
	try {
		process.kill(-proc.pid, signal);
	} catch {
		try {
			proc.kill(signal);
		} catch {
			return;
		}
	}
}

function buildSpawnEnv(
	extra: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
	const env = { ...process.env, ...extra };
	const localBin = join(ROOT, "node_modules", ".bin");
	const path = env.PATH ?? "";

	if (!path.split(":").includes(localBin))
		env.PATH = path.length > 0 ? `${localBin}:${path}` : localBin;

	return env;
}
