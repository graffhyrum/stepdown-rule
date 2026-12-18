import type { GateOutcome } from "../policy/plan";
import { formatDuration, notRunText } from "./format";
import type { WritableTarget } from "./reporter";

type FailureOutputPolicy = "bounded" | "complete";

const FAILURE_OUTPUT_EDGE_LINES = 6;
const FAILURE_OUTPUT_MAX_CHARACTERS = 6_000;

export function formatSummaryLine(outcome: GateOutcome, stepCount: number) {
	const passedCount = outcome.steps.filter((step) => step.status === "passed").length;
	const totalCount = outcome.steps.length > 0 ? outcome.steps.length : stepCount;
	const duration = formatDuration(outcome.totalDurationMs);

	if (outcome.ok) return `vet: ${passedCount}/${totalCount} checks passed (${duration})`;

	if (outcome.reason === "aborted")
		return `vet: aborted (${passedCount}/${totalCount} passed, ${duration})`;

	return `vet: ${outcome.failures.length} failed, ${passedCount}/${totalCount} passed (${duration})`;
}

export function writeNotRunSummary(outcome: GateOutcome, stream: WritableTarget) {
	const skipped = outcome.steps.filter((step) => step.status === "skipped").length;
	const cancelled = outcome.steps.filter((step) => step.status === "cancelled").length;

	const parts = [
		...(skipped > 0 ? [notRunText(skipped, "skipped")] : []),
		...(cancelled > 0 ? [notRunText(cancelled, "cancelled")] : [])
	];

	if (parts.length > 0) stream.write(`vet: ${parts.join(", ")}\n`);
}

export function writeFailures({
	outcome,
	stream,
	stdout,
	completeFailureOutputStepIds
}: {
	outcome: GateOutcome;
	stream: WritableTarget;
	stdout: { readonly write: (chunk: string) => unknown };
	completeFailureOutputStepIds: ReadonlySet<string>;
}) {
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

function writeCapturedOutput(
	output: string,
	write: (chunk: string) => unknown,
	policy: FailureOutputPolicy
) {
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
			...lines.slice(-FAILURE_OUTPUT_EDGE_LINES)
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
		`${characters.slice(0, edgeCharacters).join("")}\n… ${omitted} characters omitted …\n${characters.slice(-edgeCharacters).join("")}\n`
	);
}
