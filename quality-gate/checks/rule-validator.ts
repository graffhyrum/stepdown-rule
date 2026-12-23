export {};

const proc = Bun.spawn(
	[
		"bun",
		"lint",
		"--no-script",
		"src/**/*.ts",
		"quality-gate/**/*.ts",
		"git-hooks/**/*.ts",
		"mutation-testing/**/*.ts",
		"distribution/**/*.ts",
		"tests/**/*.ts",
		"test-support/**/*.ts"
	],
	{
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit"
	}
);

process.exit(await proc.exited);
