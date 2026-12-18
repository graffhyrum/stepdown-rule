import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { formatJsonSchema } from "../distribution/format-json-schema";
import { FileConfigJsonSchema } from "../src/services/config/schema/file";

const repoRoot = resolve(import.meta.dir, "..");

test("formatJsonSchema output equals the committed stepdown-schema.json", async () => {
	expect(await formatJsonSchema(FileConfigJsonSchema)).toBe(readCommittedSchema());
});

test("generated schema is tab-indented and ends with a newline", async () => {
	const text = await formatJsonSchema(FileConfigJsonSchema);
	expect(text.startsWith("{\n\t")).toBe(true);
	expect(text.endsWith("\n")).toBe(true);
});

// Reads HEAD, not the working tree: the build rewrites the working file with the formatter itself.
function readCommittedSchema(): string {
	const result = Bun.spawnSync(["git", "show", "HEAD:./stepdown-schema.json"], { cwd: repoRoot });
	return result.stdout.toString();
}
