import type { GateEvent, GateOutcome } from "./gate-plan";
import type { StepRowState, StepStatus, StepTerminalStatus } from "./step-result";

export type ReporterMode = "quiet" | "tty" | "stream";

type FailureOutputPolicy = "bounded" | "complete";

export type WritableTarget = {
	readonly write: (chunk: string) => unknown;
	readonly isTTY?: boolean;
	readonly columns?: number;
	readonly rows?: number;
};

export type ReporterOptions = {
	readonly mode?: ReporterMode | "auto";
	readonly completeFailureOutputStepIds?: readonly string[];
	readonly stream?: WritableTarget;
	readonly stdout?: { readonly write: (chunk: string) => unknown };
	readonly env?: Readonly<Record<string, string | undefined>>;
	readonly nowNs?: () => number;
	readonly tickIntervalMs?: number;
};

export type Reporter = {
	readonly onEvent: (event: GateEvent) => void;
	readonly dispose: () => void;
};

const CURSOR_HIDE = "\x1b[?25l";
const CURSOR_SHOW = "\x1b[?25h";
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const ANSI_RESET = "\x1b[0m";
const ANSI_GREEN = "\x1b[32m";
const ANSI_RED = "\x1b[31m";
const ANSI_YELLOW = "\x1b[33m";
const ANSI_CYAN = "\x1b[36m";
const ANSI_DIM = "\x1b[90m";
const FAILURE_OUTPUT_EDGE_LINES = 6;
const FAILURE_OUTPUT_MAX_CHARACTERS = 6_000;

type ReporterState = {
	readonly options: ReporterOptions;
	readonly stream: WritableTarget;
	readonly stdout: { readonly write: (chunk: string) => unknown };
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly completeFailureOutputStepIds: ReadonlySet<string>;
	readonly nowNs: () => number;
	readonly useColor: boolean;
	mode: ReporterMode;
	gateStartedAtNs: number;
	rows: StepRowState[];
	rowsById: Map<string, StepRowState>;
	renderedLineCount: number;
	spinnerIndex: number;
	cursorHidden: boolean;
	disposed: boolean;
	ticker?: ReturnType<typeof setInterval>;
};

export function createReporter(options: ReporterOptions = {}): Reporter {
	const state = createState(options);

	return {
		onEvent: (event) => {
			if (!state.disposed) handleEvent(state, event);
		},
		dispose: () => disposeReporter(state),
	};
}

function createState(options: ReporterOptions): ReporterState {
	const stream = options.stream ?? process.stderr;
	const stdout = options.stdout ?? process.stdout;
	const env = options.env ?? process.env;
	const nowNs = options.nowNs ?? defaultNowNs;

	return {
		options,
		stream,
		stdout,
		env,
		completeFailureOutputStepIds: new Set(options.completeFailureOutputStepIds ?? []),
		nowNs,
		useColor: !(env.NO_COLOR !== undefined && env.NO_COLOR !== ""),
		mode: options.mode !== undefined && options.mode !== "auto" ? options.mode : "quiet",
		gateStartedAtNs: nowNs(),
		rows: [],
		rowsById: new Map(),
		renderedLineCount: 0,
		spinnerIndex: 0,
		cursorHidden: false,
		disposed: false,
	};
}

function handleEvent(state: ReporterState, event: GateEvent): void {
	switch (event.type) {
		case "gate:started":
			startGate(state, event);

			return;
		case "step:started":
			handleStepStarted(state, event);

			return;
		case "step:finished":
			handleStepFinished(state, event);

			return;
		case "step:skipped":
			handleStepSkipped(state, event);

			return;
		case "gate:finished":
			finishGate(state, event.outcome);

			return;
		default:
			return event satisfies never;
	}
}

function startGate(
	state: ReporterState,
	event: Extract<GateEvent, { readonly type: "gate:started" }>,
): void {
	state.mode = resolveDisplayMode({
		requested: state.options.mode,
		stream: state.stream,
		env: state.env,
		stepCount: event.steps.length,
	});

	state.gateStartedAtNs = state.nowNs();
	state.rows = event.steps.map((step) => ({ ...step, status: "pending" }));
	state.rowsById = new Map(state.rows.map((row) => [row.id, row]));

	if (state.mode === "tty") startTty(state);
	else if (state.mode === "stream")
		state.stream.write(`vet: running ${event.steps.length} checks\n`);
}

function startTty(state: ReporterState): void {
	state.stream.write(CURSOR_HIDE);

	state.cursorHidden = true;

	renderTty(state);

	state.ticker = setInterval(() => {
		state.spinnerIndex = (state.spinnerIndex + 1) % SPINNER_FRAMES.length;

		renderTty(state);
	}, state.options.tickIntervalMs ?? 100);
}

function handleStepStarted(
	state: ReporterState,
	event: Extract<GateEvent, { readonly type: "step:started" }>,
): void {
	const row = state.rowsById.get(event.id);

	if (row !== undefined) {
		row.status = "running";
		row.startedAtNs = state.nowNs();
	}

	if (state.mode === "tty") renderTty(state);
	else if (state.mode === "stream" && event.kind === "prepare")
		state.stream.write(`▸ ${event.label}...\n`);
}

function handleStepFinished(
	state: ReporterState,
	event: Extract<GateEvent, { readonly type: "step:finished" }>,
): void {
	const row = state.rowsById.get(event.id);

	if (row !== undefined) {
		row.status = event.status;
		row.durationMs = event.durationMs;
	}

	if (event.status === "cancelled") return;

	if (state.mode === "tty") renderTty(state);
	else if (state.mode === "stream")
		state.stream.write(
			`${statusGlyph(event.status)} ${event.label} (${formatDuration(event.durationMs)})\n`,
		);
}

function handleStepSkipped(
	state: ReporterState,
	event: Extract<GateEvent, { readonly type: "step:skipped" }>,
): void {
	const row = state.rowsById.get(event.id);

	if (row !== undefined) {
		row.status = "skipped";
		row.durationMs = 0;
	}
}

function finishGate(state: ReporterState, outcome: GateOutcome): void {
	stopTicker(state);

	if (!outcome.ok && outcome.reason === "invalid-plan") {
		restoreCursor(state);

		state.stream.write(`vet: invalid plan: ${outcome.planError}\n`);

		return;
	}

	const summary = formatSummaryLine(outcome, state.rows.length);

	if (state.mode === "tty") {
		renderTty(state, summary);

		restoreCursor(state);

		writeFailures({
			outcome,
			stream: state.stream,
			stdout: state.stdout,
			completeFailureOutputStepIds: state.completeFailureOutputStepIds,
		});
	} else if (state.mode === "stream") {
		state.stream.write(`${summary}\n`);

		writeNotRunSummary(outcome, state.stream);

		writeFailures({
			outcome,
			stream: state.stream,
			stdout: state.stdout,
			completeFailureOutputStepIds: state.completeFailureOutputStepIds,
		});
	} else if (!outcome.ok) {
		writeNotRunSummary(outcome, state.stream);

		writeFailures({
			outcome,
			stream: state.stream,
			stdout: state.stdout,
			completeFailureOutputStepIds: state.completeFailureOutputStepIds,
		});
	}
}

function renderTty(state: ReporterState, summary?: string): void {
	const frame = formatTtyFrame({
		rows: state.rows,
		gateStartedAtNs: state.gateStartedAtNs,
		currentNs: state.nowNs(),
		spinnerIndex: state.spinnerIndex,
		maxWidth: Math.max(20, (state.stream.columns ?? 80) - 1),
		useColor: state.useColor,
		renderedLineCount: state.renderedLineCount,
		summary,
	});

	state.stream.write(frame.output);

	state.renderedLineCount = frame.lineCount;
}

function disposeReporter(state: ReporterState): void {
	if (state.disposed) return;

	state.disposed = true;

	stopTicker(state);

	restoreCursor(state);
}

function stopTicker(state: ReporterState): void {
	if (state.ticker === undefined) return;

	clearInterval(state.ticker);

	state.ticker = undefined;
}

function restoreCursor(state: ReporterState): void {
	if (!state.cursorHidden) return;

	state.stream.write(CURSOR_SHOW);

	state.cursorHidden = false;
}

function resolveDisplayMode(input: {
	readonly requested: ReporterOptions["mode"];
	readonly stream: WritableTarget;
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly stepCount: number;
}): ReporterMode {
	if (input.requested !== undefined && input.requested !== "auto") return input.requested;

	if (input.stream.isTTY !== true || Boolean(input.env.CI) || input.env.TERM === "dumb")
		return "stream";

	if (input.stream.rows !== undefined && input.stream.rows < input.stepCount + 3) return "stream";

	return "tty";
}

function writeFailures({
	outcome,
	stream,
	stdout,
	completeFailureOutputStepIds,
}: {
	outcome: GateOutcome;
	stream: WritableTarget;
	stdout: { readonly write: (chunk: string) => unknown };
	completeFailureOutputStepIds: ReadonlySet<string>;
}): void {
	if (outcome.ok) return;

	for (const failure of outcome.failures) {
		stream.write(`vet: step "${failure.label}" failed (exit ${failure.exitCode})\n`);

		const outputPolicy: FailureOutputPolicy = completeFailureOutputStepIds.has(failure.id)
			? "complete"
			: "bounded";

		if (failure.stdout.length > 0)
			writeCapturedOutput(failure.stdout, stdout.write.bind(stdout), outputPolicy);

		if (failure.stderr.length > 0)
			writeCapturedOutput(failure.stderr, stream.write.bind(stream), outputPolicy);
	}
}

function writeNotRunSummary(outcome: GateOutcome, stream: WritableTarget): void {
	const skipped = outcome.steps.filter((step) => step.status === "skipped").length;
	const cancelled = outcome.steps.filter((step) => step.status === "cancelled").length;

	const parts = [
		...(skipped > 0 ? [notRunText(skipped, "skipped")] : []),
		...(cancelled > 0 ? [notRunText(cancelled, "cancelled")] : []),
	];

	if (parts.length > 0) stream.write(`vet: ${parts.join(", ")}\n`);
}

function writeCapturedOutput(
	output: string,
	write: (chunk: string) => unknown,
	policy: FailureOutputPolicy,
): void {
	if (policy === "complete") {
		write(output);

		return;
	}

	const hasTrailingNewline = output.endsWith("\n");
	const lines = output.split(/\r?\n/);

	if (hasTrailingNewline) lines.pop();

	const maxLines = FAILURE_OUTPUT_EDGE_LINES * 2;
	let formattedOutput = output;

	if (lines.length > maxLines) {
		const omitted = lines.length - maxLines;

		const concise = [
			...lines.slice(0, FAILURE_OUTPUT_EDGE_LINES),
			`… ${omitted} lines omitted …`,
			...lines.slice(-FAILURE_OUTPUT_EDGE_LINES),
		].join("\n");

		formattedOutput = `${concise}\n`;
	}

	const characters = Array.from(formattedOutput);

	if (characters.length <= FAILURE_OUTPUT_MAX_CHARACTERS) {
		write(formattedOutput);

		return;
	}

	const edgeCharacters = FAILURE_OUTPUT_MAX_CHARACTERS / 2;
	const omitted = characters.length - FAILURE_OUTPUT_MAX_CHARACTERS;

	write(
		`${characters.slice(0, edgeCharacters).join("")}\n… ${omitted} characters omitted …\n${characters.slice(-edgeCharacters).join("")}\n`,
	);
}

function formatTtyFrame(input: {
	readonly rows: readonly StepRowState[];
	readonly gateStartedAtNs: number;
	readonly currentNs: number;
	readonly spinnerIndex: number;
	readonly maxWidth: number;
	readonly useColor: boolean;
	readonly renderedLineCount: number;
	readonly summary?: string;
}): { readonly output: string; readonly lineCount: number } {
	const header =
		input.summary ?? formatLiveHeader(input.rows, nsToMs(input.currentNs - input.gateStartedAtNs));

	const lines = [clampText(header, input.maxWidth)];
	const summary = summarizeRows(input.rows, input.summary !== undefined);

	for (const row of summary.rows) {
		const glyph = rowGlyph(row.status, input.spinnerIndex);
		const detail = rowDetail(row, input.currentNs);
		const line = clampText(`${glyph} ${row.label}  ${detail}`, input.maxWidth);

		lines.push(input.useColor ? `${colorForStatus(row.status)}${line}${ANSI_RESET}` : line);
	}

	if (summary.skipped > 0) lines.push(`· ${notRunText(summary.skipped, "skipped")}`);

	if (summary.cancelled > 0) lines.push(`⊘ ${notRunText(summary.cancelled, "cancelled")}`);

	const moveUp = input.renderedLineCount > 0 ? `\x1b[${input.renderedLineCount}A` : "";
	const clearRemainder = input.renderedLineCount > lines.length ? "\x1b[J" : "";

	return {
		output: `${moveUp}${lines.map((line) => `\x1b[2K${line}\n`).join("")}${clearRemainder}`,
		lineCount: lines.length,
	};
}

function summarizeRows(
	rows: readonly StepRowState[],
	final: boolean,
): {
	readonly rows: readonly StepRowState[];
	readonly skipped: number;
	readonly cancelled: number;
} {
	if (!final) return { rows, skipped: 0, cancelled: 0 };

	return {
		rows: rows.filter((row) => row.status !== "skipped" && row.status !== "cancelled"),
		skipped: rows.filter((row) => row.status === "skipped").length,
		cancelled: rows.filter((row) => row.status === "cancelled").length,
	};
}

function notRunText(count: number, status: "cancelled" | "skipped"): string {
	return `${count} check${count === 1 ? "" : "s"} ${status}`;
}

function formatSummaryLine(outcome: GateOutcome, stepCount: number): string {
	const passedCount = outcome.steps.filter((step) => step.status === "passed").length;
	const totalCount = outcome.steps.length > 0 ? outcome.steps.length : stepCount;
	const duration = formatDuration(outcome.totalDurationMs);

	if (outcome.ok) return `vet: ${passedCount}/${totalCount} checks passed (${duration})`;

	if (outcome.reason === "aborted")
		return `vet: aborted (${passedCount}/${totalCount} passed, ${duration})`;

	return `vet: ${outcome.failures.length} failed, ${passedCount}/${totalCount} passed (${duration})`;
}

function formatLiveHeader(rows: readonly StepRowState[], elapsedMs: number): string {
	const doneCount = rows.filter(
		(row) => row.status !== "pending" && row.status !== "running",
	).length;

	return `vet: ${doneCount}/${rows.length} checks (${formatDuration(elapsedMs)})`;
}

function rowGlyph(status: StepStatus, spinnerIndex: number): string {
	if (status === "running") return SPINNER_FRAMES[spinnerIndex] ?? "▸";

	if (status === "pending") return "·";

	return statusGlyph(status);
}

function rowDetail(row: StepRowState, currentNs: number): string {
	if (row.status === "pending") return "pending";

	if (row.status === "skipped") return "skipped";

	if (row.status === "running")
		return formatDuration(nsToMs(currentNs - (row.startedAtNs ?? currentNs)));

	return formatDuration(row.durationMs ?? 0);
}

function statusGlyph(status: StepTerminalStatus): string {
	switch (status) {
		case "passed":
			return "✓";
		case "failed":
			return "✗";
		case "cancelled":
			return "⊘";
		case "skipped":
			return "·";
		default:
			return status satisfies never;
	}
}

function colorForStatus(status: StepStatus): string {
	switch (status) {
		case "passed":
			return ANSI_GREEN;
		case "failed":
			return ANSI_RED;
		case "cancelled":
			return ANSI_YELLOW;
		case "running":
			return ANSI_CYAN;
		case "pending":
		case "skipped":
			return ANSI_DIM;
		default:
			return status satisfies never;
	}
}

function formatDuration(ms: number): string {
	const clamped = Number.isFinite(ms) && ms > 0 ? ms : 0;
	const roundedMs = Math.round(clamped);

	if (roundedMs < 1000) return `${roundedMs}ms`;

	if (clamped < 60_000) return `${(clamped / 1000).toFixed(2)}s`;

	const totalSeconds = Math.floor(clamped / 1000);

	return `${Math.floor(totalSeconds / 60)}m ${String(totalSeconds % 60).padStart(2, "0")}s`;
}

function clampText(text: string, maxWidth: number): string {
	if (text.length <= maxWidth) return text;

	return maxWidth <= 3 ? text.slice(0, maxWidth) : `${text.slice(0, maxWidth - 3)}...`;
}

function defaultNowNs(): number {
	return Bun.nanoseconds();
}

function nsToMs(ns: number): number {
	return ns <= 0 ? 0 : ns / 1_000_000;
}
