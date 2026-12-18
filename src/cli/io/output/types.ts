import type { CliErrorPayload } from "../errors";

export const AGENTS_SCHEMA_VERSION = 1;

export interface AgentsAnalyzeSummary {
	files: number;
	violations: number;
	circularDependencies: number;
}

export interface AgentsFixSummary {
	files: number;
	fixed: number;
	failed: number;
}

export interface AgentsEnvelope<T> {
	schemaVersion: number;
	command: string;
	ok: boolean;
	exitCode: number;
	summary: AgentsAnalyzeSummary | AgentsFixSummary;
	results: T[];
	errors: CliErrorPayload[];
}
