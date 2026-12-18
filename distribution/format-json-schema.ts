import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");

export async function formatJsonSchema(schema: unknown) {
	// WARNING: bun fmt matches the repo formatter so builds do not dirty the tracked schema.
	const proc = Bun.spawn(["bun", "fmt", "--no-script", "--stdin-filepath", "schema.json"], {
		cwd: repoRoot,
		stdin: new TextEncoder().encode(`${JSON.stringify(schema, null, "\t")}\n`),
		stdout: "pipe",
		stderr: "pipe"
	});

	const [text, errText, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited
	]);

	if (exitCode !== 0) throw new Error(`bun fmt failed (${exitCode}): ${errText}`);

	return text;
}
