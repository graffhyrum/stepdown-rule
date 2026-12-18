import { Plugin } from "../plugin-interface.ts";

const EDIT_TOOLS = new Set(["write", "edit", "notebookEdit"]);

export default Plugin.define({
	id: "format",
	async setup(ctx) {
		const registration = await ctx.tool.hook("execute.after", (event) => {
			if (event.status !== "completed" || !EDIT_TOOLS.has(event.tool)) return;

			format(ctx.location.directory);
		});

		return () => registration.dispose();
	}
});

function format(directory: string) {
	const run = Bun.spawnSync(["bun", "fmt"], {
		cwd: directory,
		stdout: "ignore",
		stderr: "pipe",
		timeout: 30_000
	});

	if ((run.exitCode ?? 1) !== 0)
		console.error(`format: bun fmt failed in ${directory}: ${run.stderr.toString().trim()}`);
}
