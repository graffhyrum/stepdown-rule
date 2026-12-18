import type { FailedStep, StepReport } from "./step-report";
import type { StepSummary, StepOutcome } from "./step-result";

export type StepAction = (signal: AbortSignal) => Promise<StepOutcome>;

export type GateStep =
	| (StepSummary & { readonly kind: "prepare"; readonly run: StepAction })
	| (StepSummary & {
			readonly kind: "concurrent";
			readonly after: readonly string[];
			readonly run: StepAction;
	  });

type GateFailure = {
	readonly ok: false;
	readonly exitCode: number;
	readonly totalDurationMs: number;
	readonly steps: readonly StepReport[];
	readonly failures: readonly FailedStep[];
};

export type GateOutcome =
	| {
			readonly ok: true;
			readonly exitCode: 0;
			readonly totalDurationMs: number;
			readonly steps: readonly StepReport[];
	  }
	| (GateFailure & {
			readonly reason: "step-failed";
			readonly failures: readonly [FailedStep, ...FailedStep[]];
	  })
	| (GateFailure & { readonly reason: "aborted" })
	| (GateFailure & { readonly reason: "invalid-plan"; readonly planError: string });

export type GateEvent =
	| { readonly type: "gate:started"; readonly steps: readonly StepSummary[] }
	| (StepSummary & { readonly type: "step:started" })
	| (StepReport & { readonly type: "step:finished" })
	| ({ readonly type: "step:skipped" } & Pick<StepSummary, "id" | "label">)
	| { readonly type: "gate:finished"; readonly outcome: GateOutcome };

export type PlanValidationResult =
	| { readonly ok: true }
	| { readonly ok: false; readonly error: string };

export function validateStepGraph(steps: readonly GateStep[]) {
	const seenIds = new Set<string>();
	const concurrentIds = new Set<string>();
	const concurrentSteps: Extract<GateStep, { readonly kind: "concurrent" }>[] = [];

	for (const step of steps) {
		if (step.id.length === 0)
			return { ok: false, error: "step id must not be empty" } satisfies PlanValidationResult;

		if (seenIds.has(step.id))
			return { ok: false, error: `duplicate step id "${step.id}"` } satisfies PlanValidationResult;

		seenIds.add(step.id);

		if (step.kind === "concurrent") {
			concurrentIds.add(step.id);

			concurrentSteps.push(step);
		}
	}

	for (const step of concurrentSteps) {
		for (const dependency of step.after) {
			if (dependency === step.id)
				return {
					ok: false,
					error: `step "${step.id}" cannot depend on itself`
				} satisfies PlanValidationResult;

			if (!concurrentIds.has(dependency)) {
				return {
					ok: false,
					error: `concurrent step "${step.id}" depends on unknown or non-concurrent step "${dependency}"`
				} satisfies PlanValidationResult;
			}
		}
	}

	return hasDependencyCycle(concurrentSteps)
		? ({ ok: false, error: "cycle detected in step dependencies" } satisfies PlanValidationResult)
		: ({ ok: true } satisfies PlanValidationResult);
}

function hasDependencyCycle(steps: readonly Extract<GateStep, { readonly kind: "concurrent" }>[]) {
	const inDegree = new Map<string, number>();
	const dependents = new Map<string, string[]>();

	for (const step of steps) {
		const dependencies = new Set(step.after);

		inDegree.set(step.id, dependencies.size);

		for (const dependency of dependencies) {
			const list = dependents.get(dependency) ?? [];

			list.push(step.id);

			dependents.set(dependency, list);
		}
	}

	const queue = [...inDegree].filter(([, degree]) => degree === 0).map(([id]) => id);
	let visited = 0;

	for (let head = 0; head < queue.length; head += 1) {
		const current = queue[head];

		if (current === undefined) continue;

		visited += 1;

		for (const dependent of dependents.get(current) ?? []) {
			const nextDegree = (inDegree.get(dependent) ?? 0) - 1;

			inDegree.set(dependent, nextDegree);

			if (nextDegree === 0) queue.push(dependent);
		}
	}

	return visited !== steps.length;
}
