export {};

const proc = Bun.spawn(
	[
		"crap4ts",
		"-c",
		"coverage/lcov.info",
		"-f",
		"lcov",
		"--include",
		"src/**/*.ts",
		"--exclude",
		"**/*.test.ts",
		"--quiet",
	],
	{
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit",
	},
);

process.exit(await proc.exited);
