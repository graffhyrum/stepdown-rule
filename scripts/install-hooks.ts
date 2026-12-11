if (import.meta.main) {
	process.exit(main());
}

function main(): number {
	const probe = Bun.spawnSync(["git", "rev-parse", "--is-inside-work-tree"], {
		stdout: "pipe",
		stderr: "ignore",
	});
	const inside = new TextDecoder().decode(probe.stdout).trim() === "true";
	if (!inside) return 0;
	const set = Bun.spawnSync(["git", "config", "core.hooksPath", "githooks"], {
		stdout: "inherit",
		stderr: "inherit",
	});
	return set.exitCode ?? 1;
}
