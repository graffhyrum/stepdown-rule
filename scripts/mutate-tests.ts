import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const configDir = join(tmpdir(), "stepdown-mutate-nocov");

await mkdir(configDir, { recursive: true });

await Bun.write(join(configDir, "bunfig.toml"), "[test]\ncoverage = false\n");

const proc = Bun.spawn([process.execPath, "test", join(root, "tests", "unified-modules.test.ts")], {
	cwd: configDir,
	stdout: "inherit",
	stderr: "inherit",
	stdin: "inherit",
});

process.exit(await proc.exited);
