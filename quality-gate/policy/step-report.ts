import type { StepIdentity, StepTerminalStatus } from "./step-result";

export type StepReport = StepIdentity & {
	readonly status: StepTerminalStatus;
	readonly durationMs: number;
};

export type FailedStep = StepIdentity & {
	readonly status: "failed";
	readonly durationMs: number;
	readonly exitCode: number;
	readonly stdout: string;
	readonly stderr: string;
	readonly spawnError?: string;
};

export type StepResult =
	| (StepReport & { readonly status: "passed" | "cancelled" | "skipped" })
	| FailedStep;

export function toStepReport(result: StepResult) {
	return {
		id: result.id,
		label: result.label,
		status: result.status,
		durationMs: result.durationMs
	};
}

export function toFailedStep(result: StepResult) {
	if (result.status !== "failed") return undefined;

	return result;
}
