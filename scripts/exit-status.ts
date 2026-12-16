export const EXIT_CODES = {
	ok: 0,
	invalidPlan: 2,
	unexpectedError: 1,
	aborted: 130,
	spawnError: 127,
} as const;

export type InterruptSignal = "SIGINT" | "SIGTERM";

export function signalExitCode(signal: InterruptSignal): number {
	return signal === "SIGINT" ? 130 : 143;
}
