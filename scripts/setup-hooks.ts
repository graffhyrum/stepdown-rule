import { statSync } from "node:fs";
import { join } from "node:path";

if (import.meta.main) {
	process.exit(main());
}

export function main(cwd = process.cwd()): number {
	if (!gitMetadataPresent(cwd)) return 0;

	const set = Bun.spawnSync(["git", "config", "core.hooksPath", ".githooks"], {
		cwd,
		stdout: "inherit",
		stderr: "inherit",
	});

	return set.exitCode ?? 1;
}

function gitMetadataPresent(cwd: string): boolean {
	try {
		const info = statSync(join(cwd, ".git"));

		return info.isDirectory() || info.isFile();
	} catch {
		return false;
	}
}
