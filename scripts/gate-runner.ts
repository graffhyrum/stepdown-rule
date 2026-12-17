import { EXIT_CODES } from "./exit-status";
import { validateStepGraph, type GateEvent, type GateOutcome, type GateStep } from "./gate-plan";
import {
	toFailedStep,
	toStepReport,
	type FailedStep,
	type StepReport,
	type StepResult,
} from "./step-result";

export type RunGateOptions = {
	readonly signal?: AbortSignal;
	readonly onEvent?: (event: GateEvent) => void;
	readonly nowNs?: () => number;
};

type PhaseContext = {
	readonly externalSignal: AbortSignal | undefined;
	readonly nowNs: () => number;
	readonly emit: (event: GateEvent) => void;
	readonly reportsById: Map<string, StepReport>;
	readonly failures: FailedStep[];
};

export function runGate(
	steps: readonly GateStep[],
	options: RunGateOptions = {},
): Promise<GateOutcome> {
	const emit = safeEmitter(options.onEvent);
	const nowNs = options.nowNs ?? defaultNowNs;
	const validation = validateStepGraph(steps);

	if (!validation.ok) return Promise.resolve(reportInvalidPlan(validation.error, emit));

	return runValidPlan({ steps, signal: options.signal, nowNs, emit });
}

function reportInvalidPlan(error: string, emit: (event: GateEvent) => void): GateOutcome {
	const outcome: GateOutcome = {
		ok: false,
		reason: "invalid-plan",
		exitCode: EXIT_CODES.invalidPlan,
		totalDurationMs: 0,
		steps: [],
		failures: [],
		planError: error,
	};

	emit({ type: "gate:finished", outcome });

	return outcome;
}

type ValidPlanInput = {
	readonly steps: readonly GateStep[];
	readonly signal: AbortSignal | undefined;
	readonly nowNs: () => number;
	readonly emit: (event: GateEvent) => void;
};

async function runValidPlan({ steps, signal, nowNs, emit }: ValidPlanInput): Promise<GateOutcome> {
	const gateStartNs = nowNs();

	emit({ type: "gate:started", steps: steps.map(({ id, label, kind }) => ({ id, label, kind })) });

	const ctx: PhaseContext = {
		externalSignal: signal,
		nowNs,
		emit,
		reportsById: new Map(),
		failures: [],
	};

	const prepareSteps = steps.filter(isPrepareStep);
	const concurrentSteps = steps.filter(isConcurrentStep);

	await runPreparePhase(prepareSteps, ctx);

	if (canRunConcurrentPhase(ctx, signal)) {
		await runConcurrentPhase(concurrentSteps, ctx);
	}

	markUnstartedSkipped(steps, ctx);

	const outcome = buildGateOutcome({
		steps: collectOrderedReports(steps, ctx.reportsById),
		failures: ctx.failures,
		aborted: (signal?.aborted ?? false) || (ctx.failures.length === 0 && hasCancelledStep(ctx)),
		totalDurationMs: nsToMs(nowNs() - gateStartNs),
	});

	emit({ type: "gate:finished", outcome });

	return outcome;
}

function canRunConcurrentPhase(ctx: PhaseContext, signal: AbortSignal | undefined): boolean {
	return ctx.failures.length === 0 && !hasCancelledStep(ctx) && !(signal?.aborted ?? false);
}

async function runPreparePhase(
	steps: readonly Extract<GateStep, { readonly kind: "prepare" }>[],
	ctx: PhaseContext,
): Promise<void> {
	for (const step of steps) {
		if (ctx.externalSignal?.aborted) break;

		ctx.emit({ type: "step:started", id: step.id, label: step.label, kind: step.kind });

		const result = await runSingleStep(
			step,
			ctx.externalSignal ?? new AbortController().signal,
			ctx.nowNs,
		);

		recordStepResult(ctx, result);

		if (result.status !== "passed") break;
	}
}

async function runConcurrentPhase(
	steps: readonly Extract<GateStep, { readonly kind: "concurrent" }>[],
	ctx: PhaseContext,
): Promise<void> {
	if (steps.length === 0) return;

	const phaseController = new AbortController();
	const onExternalAbort = () => phaseController.abort();

	if (ctx.externalSignal?.aborted) {
		phaseController.abort();
	} else {
		ctx.externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
	}

	const completed = new Set<string>();
	const started = new Set<string>();
	const inFlight = new Set<Promise<void>>();
	let stopScheduling = phaseController.signal.aborted;

	const scheduleReady = () => {
		if (stopScheduling || phaseController.signal.aborted) return;

		for (const step of steps) {
			if (started.has(step.id) || !step.after.every((dependency) => completed.has(dependency)))
				continue;

			started.add(step.id);

			ctx.emit({ type: "step:started", id: step.id, label: step.label, kind: step.kind });

			const task = runSingleStep(step, phaseController.signal, ctx.nowNs)
				.then((result) => {
					recordStepResult(ctx, result);

					if (result.status === "failed") {
						stopScheduling = true;

						phaseController.abort();
					} else if (result.status === "passed") {
						completed.add(step.id);

						scheduleReady();
					} else {
						stopScheduling = true;

						phaseController.abort();
					}
				})
				.finally(() => inFlight.delete(task));

			inFlight.add(task);
		}
	};

	scheduleReady();

	while (inFlight.size > 0) await Promise.allSettled(inFlight);

	ctx.externalSignal?.removeEventListener("abort", onExternalAbort);
}

async function runSingleStep(
	step: GateStep,
	signal: AbortSignal,
	nowNs: () => number,
): Promise<StepResult> {
	const startedAt = nowNs();
	let outcome;

	try {
		outcome = await step.run(signal);
	} catch (error) {
		outcome = {
			kind: "failed" as const,
			exitCode: EXIT_CODES.unexpectedError,
			stdout: "",
			stderr: `${error instanceof Error ? error.message : String(error)}\n`,
		};
	}

	const durationMs = nsToMs(nowNs() - startedAt);

	switch (outcome.kind) {
		case "passed":
			return { id: step.id, label: step.label, status: "passed", durationMs };
		case "cancelled":
			return { id: step.id, label: step.label, status: "cancelled", durationMs };
		case "failed":
			return { id: step.id, label: step.label, status: "failed", durationMs, ...outcome };
		default:
			return outcome satisfies never;
	}
}

function recordStepResult(ctx: PhaseContext, result: StepResult): void {
	const report = toStepReport(result);

	ctx.reportsById.set(result.id, report);

	ctx.emit({ type: "step:finished", ...report });

	const failure = toFailedStep(result);

	if (failure !== undefined) ctx.failures.push(failure);
}

function markUnstartedSkipped(steps: readonly GateStep[], ctx: PhaseContext): void {
	for (const step of steps) {
		if (ctx.reportsById.has(step.id)) continue;

		ctx.reportsById.set(step.id, {
			id: step.id,
			label: step.label,
			status: "skipped",
			durationMs: 0,
		});

		ctx.emit({ type: "step:skipped", id: step.id, label: step.label });
	}
}

function collectOrderedReports(
	steps: readonly GateStep[],
	reportsById: ReadonlyMap<string, StepReport>,
): StepReport[] {
	const reports: StepReport[] = [];

	for (const step of steps) {
		const report = reportsById.get(step.id);

		if (report !== undefined) reports.push(report);
	}

	return reports;
}

function hasCancelledStep(ctx: PhaseContext): boolean {
	return [...ctx.reportsById.values()].some((report) => report.status === "cancelled");
}

function buildGateOutcome(input: {
	readonly steps: readonly StepReport[];
	readonly failures: readonly FailedStep[];
	readonly aborted: boolean;
	readonly totalDurationMs: number;
}): GateOutcome {
	if (input.aborted) {
		return {
			ok: false,
			reason: "aborted",
			exitCode: EXIT_CODES.aborted,
			totalDurationMs: input.totalDurationMs,
			steps: input.steps,
			failures: input.failures,
		};
	}

	const [firstFailure, ...restFailures] = input.failures;

	if (firstFailure !== undefined) {
		return {
			ok: false,
			reason: "step-failed",
			exitCode: firstFailure.exitCode,
			totalDurationMs: input.totalDurationMs,
			steps: input.steps,
			failures: [firstFailure, ...restFailures],
		};
	}

	return {
		ok: true,
		exitCode: EXIT_CODES.ok,
		totalDurationMs: input.totalDurationMs,
		steps: input.steps,
	};
}

function isPrepareStep(step: GateStep): step is Extract<GateStep, { readonly kind: "prepare" }> {
	return step.kind === "prepare";
}

function isConcurrentStep(
	step: GateStep,
): step is Extract<GateStep, { readonly kind: "concurrent" }> {
	return step.kind === "concurrent";
}

function defaultNowNs(): number {
	return Bun.nanoseconds();
}

function nsToMs(ns: number): number {
	return ns <= 0 ? 0 : ns / 1_000_000;
}

function safeEmitter(
	onEvent: ((event: GateEvent) => void) | undefined,
): (event: GateEvent) => void {
	return (event) => {
		try {
			(onEvent ?? noopEvent)(event);
		} catch {
			// A throwing observer must not change the gate outcome.
		}
	};
}

function noopEvent(): void {}
