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

export type StepRowState = StepSummary & {
	status: StepStatus;
	startedAtNs?: number;
	durationMs?: number;
};
