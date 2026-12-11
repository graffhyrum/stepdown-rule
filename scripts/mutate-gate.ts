export {};

const proc = Bun.spawn(
	["mutate4ts", "--test-command", "bun scripts/mutate-tests.ts", "src/engine/graph/algorithms.ts"],
	{
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit",
	},
);

process.exit(await proc.exited);
