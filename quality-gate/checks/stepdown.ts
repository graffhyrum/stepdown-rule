export {};

const proc = Bun.spawn(
	[
		"bun",
		"src/cli.ts",
		"analyze",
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
