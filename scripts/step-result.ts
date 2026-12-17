export type StepOutcome =
	| { readonly kind: "passed" }
	| {
			readonly kind: "failed";
			readonly exitCode: number;
			readonly stdout: string;
			readonly stderr: string;
			readonly spawnError?: string;
	  }
	| {
			readonly kind: "cancelled";
			stdout: string;
			stderr: string;
	  };

export type StepTerminalStatus = StepOutcome["kind"] | "skipped";

export type StepStatus = "pending" | "running" | StepTerminalStatus;

export type StepIdentity = {
	readonly id: string;
	readonly label: string;
};

export type StepSummary = StepIdentity & {
	readonly kind: "prepare" | "concurrent";
};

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

export type StepRowState = StepSummary & {
	status: StepStatus;
	startedAtNs?: number;
	durationMs?: number;
};

export function toStepReport(result: StepResult): StepReport {
	return {
		id: result.id,
		label: result.label,
		status: result.status,
		durationMs: result.durationMs,
	};
}

export function toFailedStep(result: StepResult): FailedStep | undefined {
	if (result.status !== "failed") return undefined;

	return result;
}
