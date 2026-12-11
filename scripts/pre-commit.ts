#!/usr/bin/env bun
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SOURCE_EXT = /\.(cts|mts|tsx?)$/;

if (import.meta.main) {
	process.exit(await main());
}

export async function main(): Promise<number> {
	const selected = await capture(["file-selector", "--staged"]);
	if (selected.exitCode !== 0) {
		writeCaptured(selected);
		return selected.exitCode;
	}
	const files = selected.stdout
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
	if (files.length === 0) return 0;

	const formatCode = await runInherit([
		"bun",
		"fmt",
		"--no-script",
		"--check",
		"--no-error-on-unmatched-pattern",
		...files,
	]);
	if (formatCode !== 0) return formatCode;

	const sourceFiles = files.filter((file) => SOURCE_EXT.test(file));
	if (sourceFiles.length === 0) return 0;

	const lintCode = await runInherit(["bun", "lint", "--type-aware", ...sourceFiles]);
	if (lintCode !== 0) return lintCode;

	const dir = await mkdtemp(join(tmpdir(), "stepdown-files-"));
	const list = join(dir, "files.txt");
	await Bun.write(list, `${sourceFiles.join("\n")}\n`);
	return runFileScopedGates(list);
}

async function runFileScopedGates(list: string): Promise<number> {
	const gates: readonly (readonly string[])[] = [
		["bun", "src/cli.ts", "analyze", "--files-from", list],
		["rule-validator", "--files-from", list],
	];
	for (const argv of gates) {
		const code = await runInherit(argv);
		if (code !== 0) return code;
	}
	return runCrap(list);
}

async function runCrap(list: string): Promise<number> {
	const text = await Bun.file(list).text();
	const srcFiles = text
		.split("\n")
		.map((line) => line.trim())
		.filter(isCrapTarget);
	if (srcFiles.length === 0) return 0;
	const crapList = `${list}.crap`;
	await Bun.write(crapList, `${srcFiles.join("\n")}\n`);
	return runInherit([
		"crap4ts",
		"-c",
		"coverage/lcov.info",
		"-f",
		"lcov",
		"--include",
		"src/**/*.ts",
		"--exclude",
		"**/*.test.ts",
		"--files-from",
		crapList,
		"--quiet",
	]);
}

function isCrapTarget(file: string): boolean {
	return file.startsWith("src/") && file.endsWith(".ts") && !file.endsWith(".test.ts");
}

async function runInherit(argv: readonly string[]): Promise<number> {
	const proc = Bun.spawn(resolveArgv(argv), {
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit",
	});
	return proc.exited;
}

async function capture(argv: readonly string[]): Promise<{
	readonly exitCode: number;
	readonly stdout: string;
	readonly stderr: string;
}> {
	const proc = Bun.spawn(resolveArgv(argv), {
		stdout: "pipe",
		stderr: "pipe",
		stdin: "ignore",
	});
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return { exitCode, stdout, stderr };
}

function resolveArgv(argv: readonly string[]): string[] {
	const [command, ...rest] = argv;
	if (command === undefined) return [];
	if (command === "bun") return [process.execPath, ...rest];
	if (command === "file-selector" || command === "rule-validator" || command === "crap4ts") {
		return [join(import.meta.dir, "..", "node_modules", ".bin", command), ...rest];
	}
	return [...argv];
}

function writeCaptured(result: { readonly stdout: string; readonly stderr: string }): void {
	if (result.stdout.length > 0) process.stdout.write(result.stdout);
	if (result.stderr.length > 0) process.stderr.write(result.stderr);
}
