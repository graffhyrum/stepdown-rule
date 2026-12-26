import { join } from "node:path";

const RUN_ID = "20261224T204439Z";

const OUTPUT_DIR =
	process.env.STEPDOWN_PROFILE_DIR ??
	join(import.meta.dir, "..", "tests", "artifacts", "perf", RUN_ID);

const SCENARIO = "analyze_self_gate";

const STARTED_NS = Bun.nanoseconds();

const STARTED_ISO = new Date().toISOString();

const PID = process.pid;

type SpanEvent = {
	name: string;
	variant?: string;
	startNs: number;
	endNs: number;
};

type SpanSummaryRow = {
	span_name: string;
	count: number;
	p50_us: number;
	p95_us: number;
	cumulative_us: number;
	max_us: number;
};

type TraceEvent = {
	cat: string;
	name: string;
	ph: "X";
	ts: number;
	dur: number;
	pid: number;
	tid: number;
	args: Record<string, string | number>;
};

const spans: SpanEvent[] = [];

const traceEvents: TraceEvent[] = [];

let boundaryOpen: { name: string; startNs: number } | undefined;

let flushed = false;

export function beginSpan() {
	return Bun.nanoseconds();
}

export function closeBoundarySpan(name: string) {
	if (boundaryOpen?.name !== name) return;

	const { startNs } = boundaryOpen;

	boundaryOpen = undefined;

	endSpan(name, startNs);
}

export function endSpan(name: string, startNs: number, variant?: string) {
	const endNs = Bun.nanoseconds();

	const durationUs = (endNs - startNs) / 1000;

	spans.push({ name, variant, startNs, endNs });

	traceEvents.push({
		cat: "stepdown",
		name: variant ? `${name}:${variant}` : name,
		ph: "X",
		ts: (startNs - STARTED_NS) / 1000,
		dur: durationUs,
		pid: PID,
		tid: 1,
		args: {}
	});
}

export function openBoundarySpan(name: string) {
	boundaryOpen = { name, startNs: Bun.nanoseconds() };
}

export function installFlushHook() {
	process.on("exit", flush);
}

async function flush() {
	if (flushed) return;

	flushed = true;

	const rows = summarizeSpans();

	const pipelineRow = rows.find((row) => row.span_name === "pipeline.run");

	const parseRow = rows.find((row) => row.span_name === "parse_content");

	const parseShare =
		pipelineRow && pipelineRow.cumulative_us > 0
			? (parseRow?.cumulative_us ?? 0) / pipelineRow.cumulative_us
			: 0;

	const hypothesisVerdict = parseShare > 0.5;

	const hypothesisEvidence = `parse_content ${parseRow?.cumulative_us ?? 0}us / pipeline.run ${pipelineRow?.cumulative_us ?? 0}us = ${Math.round(parseShare * 1000) / 10}%`;

	const artifactsWritten = ["span_summary.json", "trace_events.json", "perf.profile.jsonl"];

	const durationSec = (Bun.nanoseconds() - STARTED_NS) / 1e9;

	await Bun.write(join(OUTPUT_DIR, "span_summary.json"), `${JSON.stringify(rows, null, "\t")}\n`, {
		createPath: false
	});

	await Bun.write(
		join(OUTPUT_DIR, "trace_events.json"),
		`${JSON.stringify({ traceEvents }, null, "\t")}\n`,
		{ createPath: false }
	);

	await Bun.write(
		join(OUTPUT_DIR, "perf.profile.jsonl"),
		renderJsonl(rows, {
			hypothesisVerdict,
			hypothesisEvidence,
			artifactsWritten,
			durationSec
		}),
		{ createPath: false }
	);
}

function summarizeSpans() {
	const grouped = new Map<string, number[]>();

	for (const span of spans) {
		const key = span.variant ? `${span.name}:${span.variant}` : span.name;

		const values = grouped.get(key) ?? [];

		values.push((span.endNs - span.startNs) / 1000);

		grouped.set(key, values);
	}

	const rows: SpanSummaryRow[] = [];

	for (const [span_name, samples] of grouped) {
		const sorted = [...samples].sort((a, b) => a - b);

		rows.push({
			span_name,
			count: sorted.length,
			p50_us: roundUs(quantile(sorted, 0.5)),
			p95_us: roundUs(quantile(sorted, 0.95)),
			cumulative_us: roundUs(sorted.reduce((sum, value) => sum + value, 0)),
			max_us: roundUs(sorted.at(-1) ?? 0)
		});
	}

	return rows.sort((a, b) => b.cumulative_us - a.cumulative_us);
}

function quantile(sorted: number[], p: number) {
	return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? 0;
}

function roundUs(value: number) {
	return Math.round(value * 10) / 10;
}

function renderJsonl(
	rows: SpanSummaryRow[],
	context: {
		hypothesisVerdict: boolean;
		hypothesisEvidence: string;
		artifactsWritten: string[];
		durationSec: number;
	}
) {
	const lines: Array<Record<string, unknown>> = [
		{
			event: "perf.profile.run_start",
			run_id: RUN_ID,
			scenario: SCENARIO,
			timestamp: STARTED_ISO,
			pid: PID,
			env_flag: "STEPDOWN_PROFILE=1",
			instrumentation: "profiling/preload.ts"
		}
	];

	for (const row of rows) {
		lines.push({
			event: "perf.profile.span_summary",
			run_id: RUN_ID,
			scenario: SCENARIO,
			...row
		});
	}

	lines.push(
		{
			event: "perf.profile.hypothesis_evaluated",
			run_id: RUN_ID,
			scenario: SCENARIO,
			name: "parse_content_exceeds_50pct_of_pipeline_run",
			verdict: context.hypothesisVerdict ? "supports" : "rejects",
			evidence: `${context.hypothesisEvidence}; see span_summary.json`
		},
		{
			event: "perf.profile.run_complete",
			run_id: RUN_ID,
			scenario: SCENARIO,
			duration_sec: Math.round(context.durationSec * 1000) / 1000,
			span_count: spans.length,
			artifacts_written: context.artifactsWritten
		}
	);

	return `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`;
}
