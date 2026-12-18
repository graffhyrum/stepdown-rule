export {};

const proc = Bun.spawn(
	[
		"mutate4ts",
		"--test-command",
		"bun mutation-testing/test-runner.ts",
		"src/engine/graph/algorithms.ts"
	],
	{
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit"
	}
);

process.exit(await proc.exited);
