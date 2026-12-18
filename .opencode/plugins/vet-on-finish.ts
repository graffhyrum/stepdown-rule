import { Plugin } from "../plugin-interface.ts";

const MAX_FIX_ATTEMPTS = 3;
const VET_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_CHARS = 4_000;

export default Plugin.define({
	id: "vet-on-finish",
	setup(ctx) {
		const abort = new AbortController();
		const attempts = new Map<string, number>();

		const subscription = (async () => {
			for await (const event of ctx.event.subscribe({
				types: ["session.execution.succeeded"],
				signal: abort.signal
			})) {
				if (event.location?.directory !== ctx.location.directory) continue;

				const sessionID = event.data.sessionID;
				const output = vet(ctx.location.directory);

				if (output === undefined) {
					attempts.delete(sessionID);

					continue;
				}

				const attempt = (attempts.get(sessionID) ?? 0) + 1;

				attempts.set(sessionID, attempt);

				if (attempt > MAX_FIX_ATTEMPTS) {
					if (attempt === MAX_FIX_ATTEMPTS + 1)
						console.error(
							`vet-on-finish: stopped reprompting ${sessionID} after ${MAX_FIX_ATTEMPTS} attempts`
						);

					continue;
				}

				await ctx.session.prompt({
					sessionID,
					text: `bun vet failed. Fix the failing checks, then re-run bun vet to confirm.\n\n${output}`
				});
			}
		})().catch((error: unknown) => console.error("vet-on-finish:", error));

		return () => {
			abort.abort();

			return subscription;
		};
	}
});

function vet(directory: string) {
	const run = Bun.spawnSync(["bun", "vet"], {
		cwd: directory,
		stdout: "pipe",
		stderr: "pipe",
		timeout: VET_TIMEOUT_MS
	});

	if ((run.exitCode ?? 1) === 0) return undefined;

	const output = `${run.stdout.toString()}\n${run.stderr.toString()}`.trim();

	return output.slice(-MAX_OUTPUT_CHARS);
}
