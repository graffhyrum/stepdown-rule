import { type } from "arktype";

const ModelParamSchema = type({
	id: "string",
	value: "string"
});

/**
 * Base agent-hook input. Fields optional so scripts fail-open when a harness
 * omits them or tests pass a subset. Extra keys kept (ArkType default).
 */
export const CommonHookInputSchema = type({
	"conversation_id?": "string",
	"generation_id?": "string",
	"model?": "string",
	"model_id?": "string",
	"model_params?": ModelParamSchema.array(),
	"hook_event_name?": "string",
	"cursor_version?": "string",
	"workspace_roots?": "string[]",
	"user_email?": "string | null",
	"transcript_path?": "string | null"
});

const HookRunStatusSchema = type("'completed' | 'aborted' | 'error'");

const StopHookFieldsSchema = type({
	"status?": HookRunStatusSchema,
	"loop_count?": "number.integer >= 0",
	"reason?": "string",
	"stopHookActive?": "boolean",
	"hookEventName?": "string",
	"sessionId?": "string",
	"cwd?": "string",
	"workspaceRoot?": "string",
	"lastAssistantMessage?": "string"
});

export const StopHookInputSchema = CommonHookInputSchema.merge(StopHookFieldsSchema);

export type StopHookInput = typeof StopHookInputSchema.infer;

/**
 * Dual-harness stop stdout.
 * - Cursor: non-empty `followup_message` auto-submits next user turn
 * - Grok: `decision: "block"` + `reason` blocks stop and feeds reason to the agent
 */
export const StopHookOutputSchema = type({
	"followup_message?": "string",
	"decision?": "'block'",
	"reason?": "string"
});

export type StopHookOutput = typeof StopHookOutputSchema.infer;
