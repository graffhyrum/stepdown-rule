import { join } from "node:path";

if (import.meta.main) {
	process.exit(await main());
}

export async function main(cwd = process.cwd()) {
	if (!(await gitMetadataPresent(cwd))) return 0;

	const set = Bun.spawnSync(["git", "config", "core.hooksPath", ".githooks"], {
		cwd,
		stdout: "inherit",
		stderr: "inherit"
	});

	return set.exitCode ?? 1;
}

async function gitMetadataPresent(cwd: string) {
	try {
		const info = await Bun.file(join(cwd, ".git")).stat();

		return info.isDirectory() || info.isFile();
	} catch {
		return false;
	}
}
