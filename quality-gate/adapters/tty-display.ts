import type { StepRowState, StepStatus, StepTerminalStatus } from "../policy/step-result";
import { clampText, formatDuration, nsToMs, notRunText } from "./format";

const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const ANSI_RESET = "\x1b[0m";
const ANSI_GREEN = "\x1b[32m";
const ANSI_RED = "\x1b[31m";
const ANSI_YELLOW = "\x1b[33m";
const ANSI_CYAN = "\x1b[36m";
const ANSI_DIM = "\x1b[90m";

export function nextSpinnerIndex(index: number) {
	return (index + 1) % SPINNER_FRAMES.length;
}

export function formatTtyFrame(input: {
	readonly rows: readonly StepRowState[];
	readonly gateStartedAtNs: number;
	readonly currentNs: number;
	readonly spinnerIndex: number;
	readonly maxWidth: number;
	readonly useColor: boolean;
	readonly renderedLineCount: number;
	readonly summary?: string;
}) {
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
		lineCount: lines.length
	};
}

function summarizeRows(rows: readonly StepRowState[], final: boolean) {
	if (!final) return { rows, skipped: 0, cancelled: 0 };

	return {
		rows: rows.filter((row) => row.status !== "skipped" && row.status !== "cancelled"),
		skipped: rows.filter((row) => row.status === "skipped").length,
		cancelled: rows.filter((row) => row.status === "cancelled").length
	};
}

function formatLiveHeader(rows: readonly StepRowState[], elapsedMs: number) {
	const doneCount = rows.filter(
		(row) => row.status !== "pending" && row.status !== "running"
	).length;

	return `vet: ${doneCount}/${rows.length} checks (${formatDuration(elapsedMs)})`;
}

function rowGlyph(status: StepStatus, spinnerIndex: number) {
	if (status === "running") return SPINNER_FRAMES[spinnerIndex] ?? "▸";

	if (status === "pending") return "·";

	return statusGlyph(status);
}

function rowDetail(row: StepRowState, currentNs: number) {
	if (row.status === "pending") return "pending";

	if (row.status === "skipped") return "skipped";

	if (row.status === "running")
		return formatDuration(nsToMs(currentNs - (row.startedAtNs ?? currentNs)));

	return formatDuration(row.durationMs ?? 0);
}

export function statusGlyph(status: StepTerminalStatus) {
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

function colorForStatus(status: StepStatus) {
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
