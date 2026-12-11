export {};

const proc = Bun.spawn(["bun", "test", "--coverage"], {
	env: { ...process.env, AGENT: "1" },
	stdout: "inherit",
	stderr: "inherit",
	stdin: "inherit",
});

process.exit(await proc.exited);
