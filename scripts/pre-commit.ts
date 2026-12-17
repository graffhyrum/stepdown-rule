#!/usr/bin/env bun
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendMetric, METRICS_PATH } from "./vet-metrics";

const SOURCE_EXT = /\.(cts|mts|tsx?)$/;

if (import.meta.main) {
	process.exit(await main());
}

export async function main(options: PreCommitOptions = {}): Promise<number> {
	const spawn = options.spawn ?? defaultSpawn;
	const metricsPath = options.metricsPath ?? METRICS_PATH;
	const clock = options.clock ?? Date.now;
	const writeOut = options.stdout ?? ((text: string) => process.stdout.write(text));
	const writeErr = options.stderr ?? ((text: string) => process.stderr.write(text));
	const started = clock();
	let exitCode = 1;
	let fileCount = 0;
	let failedStep: string | null = "unexpected";

	try {
		const outcome = await execute(spawn, writeOut, writeErr);

		exitCode = outcome.exitCode;

		fileCount = outcome.fileCount;

		failedStep = outcome.failedStep;
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);

		writeErr(`pre-commit: ${text}\n`);

		exitCode = 1;

		failedStep = "unexpected";
	}

	const finished = clock();

	await appendMetric(metricsPath, {
		timestamp: new Date(finished).toISOString(),
		hook: "pre-commit",
		durationMs: finished - started,
		fileCount,
		exitCode,
		failedStep,
	});

	return exitCode;
}

async function execute(
	spawn: Spawn,
	writeOut: (text: string) => void,
	writeErr: (text: string) => void,
): Promise<Outcome> {
	const status = await spawn(["git", "status", "--porcelain=v1"], "capture");

	if (status.exitCode !== 0) {
		writeCaptured(status, writeOut, writeErr);

		return { exitCode: status.exitCode, fileCount: 0, failedStep: "git-status" };
	}

	const overlap = stagedWithUnstagedEdits(status.stdout);

	if (overlap.length > 0) {
		writeErr(partialMessage(overlap));

		return { exitCode: 1, fileCount: 0, failedStep: "partial-stage" };
	}

	const selected = await spawn(["file-selector", "--staged"], "capture");

	if (selected.exitCode !== 0) {
		writeCaptured(selected, writeOut, writeErr);

		return { exitCode: selected.exitCode, fileCount: 0, failedStep: "file-selector" };
	}

	const files = textLines(selected.stdout);

	if (files.length === 0) return { exitCode: 0, fileCount: 0, failedStep: null };

	const checked = await runChecks(files, spawn);

	return { exitCode: checked.exitCode, fileCount: files.length, failedStep: checked.failedStep };
}

async function runChecks(files: readonly string[], spawn: Spawn): Promise<Check> {
	const fmt = await spawn(
		["bun", "fmt", "--no-script", "--check", "--no-error-on-unmatched-pattern", ...files],
		"inherit",
	);

	if (fmt.exitCode !== 0) return { exitCode: fmt.exitCode, failedStep: "fmt" };

	const sources = files.filter((file) => isSource(file));

	if (sources.length === 0) return { exitCode: 0, failedStep: null };

	const lint = await spawn(
		["bun", "lint", "--type-aware", "--no-error-on-unmatched-pattern", ...sources],
		"inherit",
	);

	if (lint.exitCode !== 0) return { exitCode: lint.exitCode, failedStep: "lint" };

	return runSourceGates(sources, spawn);
}

async function runSourceGates(files: readonly string[], spawn: Spawn): Promise<Check> {
	const dir = await mkdtemp(join(tmpdir(), "stepdown-files-"));

	try {
		const stepdownFiles = files.filter((file) => !isViolationCorpus(file));

		if (stepdownFiles.length > 0) {
			const stepdownList = join(dir, "stepdown-files.txt");

			await Bun.write(stepdownList, `${stepdownFiles.join("\n")}\n`);

			const stepdown = await spawn(
				["bun", "src/cli.ts", "analyze", "--files-from", stepdownList],
				"inherit",
			);

			if (stepdown.exitCode !== 0) return { exitCode: stepdown.exitCode, failedStep: "stepdown" };
		}

		const list = join(dir, "files.txt");

		await Bun.write(list, `${files.join("\n")}\n`);

		const rules = await spawn(["rule-validator", "--files-from", list], "inherit");

		if (rules.exitCode !== 0) return { exitCode: rules.exitCode, failedStep: "rule-validator" };

		return { exitCode: 0, failedStep: null };
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

function isViolationCorpus(file: string): boolean {
	return file.startsWith("fixtures/");
}

export function stagedWithUnstagedEdits(porcelain: string): string[] {
	const paths: string[] = [];

	for (const line of porcelain.split("\n")) {
		const row = line.endsWith("\r") ? line.slice(0, -1) : line;

		if (row.length < 4) continue;

		const indexStatus = row.charAt(0);
		const workStatus = row.charAt(1);

		if (indexStatus === " " || indexStatus === "?" || indexStatus === "!") continue;

		if (workStatus === " ") continue;

		const path = porcelainPath(row);

		if (path.length > 0) paths.push(path);
	}

	return paths;
}

function porcelainPath(row: string): string {
	const rest = row.slice(3);
	const arrow = rest.lastIndexOf(" -> ");
	const raw = arrow >= 0 ? rest.slice(arrow + 4) : rest;

	return unquoteGitPath(raw.trim());
}

function unquoteGitPath(path: string): string {
	if (path.length >= 2 && path.startsWith('"') && path.endsWith('"')) {
		return path.slice(1, -1).replaceAll('\\"', '"').replaceAll("\\\\", "\\");
	}

	return path;
}

function partialMessage(paths: readonly string[]): string {
	const listed = paths.map((path) => `  ${path}`).join("\n");

	return `pre-commit: staged files also have unstaged edits:\n${listed}\nStage or stash those edits before committing.\n`;
}

function textLines(text: string): string[] {
	const lines: string[] = [];

	for (const line of text.split("\n")) {
		const stripped = line.endsWith("\r") ? line.slice(0, -1) : line;

		if (stripped.length > 0) lines.push(stripped);
	}

	return lines;
}

function writeCaptured(
	result: CommandResult,
	writeOut: (text: string) => void,
	writeErr: (text: string) => void,
): void {
	if (result.stdout.length > 0) writeOut(result.stdout);

	if (result.stderr.length > 0) writeErr(result.stderr);
}

function isSource(file: string): boolean {
	return SOURCE_EXT.test(file);
}

async function defaultSpawn(argv: readonly string[], mode: SpawnMode): Promise<CommandResult> {
	const proc = Bun.spawn(resolveArgv(argv), {
		stdout: mode === "inherit" ? "inherit" : "pipe",
		stderr: mode === "inherit" ? "inherit" : "pipe",
		stdin: "ignore",
	});

	if (mode === "inherit") {
		return { exitCode: await proc.exited, stdout: "", stderr: "" };
	}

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

	if (command === "file-selector" || command === "rule-validator") {
		return [join(import.meta.dir, "..", "node_modules", ".bin", command), ...rest];
	}

	return [...argv];
}

type SpawnMode = "capture" | "inherit";

type CommandResult = {
	readonly exitCode: number;
	readonly stdout: string;
	readonly stderr: string;
};

type Spawn = (argv: readonly string[], mode: SpawnMode) => Promise<CommandResult>;

type Check = {
	readonly exitCode: number;
	readonly failedStep: string | null;
};

type Outcome = Check & {
	readonly fileCount: number;
};

type PreCommitOptions = {
	readonly spawn?: Spawn;
	readonly metricsPath?: string;
	readonly clock?: () => number;
	readonly stdout?: (text: string) => void;
	readonly stderr?: (text: string) => void;
};
