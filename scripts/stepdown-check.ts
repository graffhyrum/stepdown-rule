export {};

const proc = Bun.spawn(
	["bun", "src/cli.ts", "analyze", "src/**/*.ts", "scripts/**/*.ts", "tests/**/*.ts"],
	{
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit",
	},
);

process.exit(await proc.exited);
