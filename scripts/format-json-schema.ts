import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");

// Uses bun fmt so the output matches the repo's formatter and a build does not dirty the tracked schema file.
export async function formatJsonSchema(schema: unknown): Promise<string> {
	const proc = Bun.spawn(["bun", "fmt", "--no-script", "--stdin-filepath", "schema.json"], {
		cwd: repoRoot,
		stdin: new TextEncoder().encode(`${JSON.stringify(schema, null, "\t")}\n`),
		stdout: "pipe",
		stderr: "pipe",
	});

	const [text, errText, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);

	if (exitCode !== 0) throw new Error(`bun fmt failed (${exitCode}): ${errText}`);

	return text;
}
