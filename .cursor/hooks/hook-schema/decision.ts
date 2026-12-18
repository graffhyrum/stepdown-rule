import type { StopHookInput, StopHookOutput } from "./schema";

/** Whether this stop event should run the quality gate. */
export function shouldRunStopGate(input: StopHookInput) {
	// WARNING: Grok session-end observe reports a reason other than end_turn.
	// WARNING: Cursor reports only completed agent turns.
	return (
		(input.reason === undefined || input.reason === "end_turn") &&
		(input.status === undefined || input.status === "completed")
	);
}

/** Failure payload understood by both Cursor (followup) and Grok (block decision). */
export function blockStopOutput(message: string) {
	return {
		decision: "block",
		reason: message,
		followup_message: message
	} satisfies StopHookOutput;
}
