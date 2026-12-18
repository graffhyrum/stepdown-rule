type Registration = {
	readonly dispose: () => Promise<void>;
};

type Cleanup = () => Promise<void> | void;

type ToolHookEvent = {
	readonly tool: string;
	readonly status: "completed" | "error";
	readonly input: unknown;
};

type Hooks<Spec> = <Name extends keyof Spec>(
	name: Name,
	callback: (input: Spec[Name]) => Promise<void> | void
) => Promise<Registration>;

type ToolHooks = {
	readonly "execute.after": ToolHookEvent;
};

type ExecutionSucceededEvent = {
	readonly location?: {
		readonly directory: string;
	};
	readonly data: {
		readonly sessionID: string;
	};
};

type EventContext = {
	subscribe(options: {
		types: readonly ["session.execution.succeeded"];
		signal?: AbortSignal;
	}): AsyncIterable<ExecutionSucceededEvent>;
};

type SessionContext = {
	readonly prompt: (input: { sessionID: string; text: string }) => Promise<unknown>;
};

type PluginContext = {
	readonly location: {
		readonly directory: string;
	};
	readonly event: EventContext;
	readonly session: SessionContext;
	readonly tool: {
		readonly hook: Hooks<ToolHooks>;
	};
};

export type PluginDefinition = {
	readonly id: string;
	readonly setup: (context: PluginContext) => Promise<Cleanup | void> | Cleanup | void;
};

/**
 * Vendored subset of `@opencode/plugin@2.6.3` (server / Promise entrypoint).
 * Source: https://unpkg.com/@opencode/plugin@2.6.3/dist/promise/plugin.d.ts
 *         https://unpkg.com/@opencode/plugin@2.6.3/dist/promise/tool.d.ts
 *         https://unpkg.com/@opencode/plugin@2.6.3/dist/promise/registration.d.ts
 * Events: https://unpkg.com/@opencode/protocol@2.6.3/dist/groups/event.d.ts
 * The full `Context` pulls in ~20 domains plus `@opencode/client`, `@opencode/schema`
 * and `effect`; copying it whole would restore the dependency tree we removed. Pull
 * only the declarations a new hook needs from those files when this surface grows.
 */
export const Plugin = {
	define(plugin: PluginDefinition) {
		return plugin;
	}
};
