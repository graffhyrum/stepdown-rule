import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SOURCE_EXT = /\.(cts|mts|tsx?)$/;

export type SpawnMode = "capture" | "inherit";

export type CommandResult = {
	readonly exitCode: number;
	readonly stdout: string;
	readonly stderr: string;
};

export type Spawn = (argv: readonly string[], mode: SpawnMode) => Promise<CommandResult>;

export type ValidationOutcome = {
	readonly exitCode: number;
	readonly fileCount: number;
	readonly failedStep: string | null;
	readonly stdout: string;
	readonly stderr: string;
};

export async function validateStaged(spawn: Spawn) {
	return execute(spawn);
}

async function execute(spawn: Spawn) {
	const status = await spawn(["git", "status", "--porcelain=v1"], "capture");

	if (status.exitCode !== 0)
		return {
			exitCode: status.exitCode,
			fileCount: 0,
			failedStep: "git-status",
			stdout: status.stdout,
			stderr: status.stderr
		};

	const overlap = stagedWithUnstagedEdits(status.stdout);

	if (overlap.length > 0)
		return {
			exitCode: 1,
			fileCount: 0,
			failedStep: "partial-stage",
			stdout: "",
			stderr: partialMessage(overlap)
		};

	const selected = await spawn(["file-selector", "--staged"], "capture");

	if (selected.exitCode !== 0)
		return {
			exitCode: selected.exitCode,
			fileCount: 0,
			failedStep: "file-selector",
			stdout: selected.stdout,
			stderr: selected.stderr
		};

	const files = textLines(selected.stdout);

	if (files.length === 0)
		return { exitCode: 0, fileCount: 0, failedStep: null, stdout: "", stderr: "" };

	const checked = await runChecks(files, spawn);

	return { ...checked, fileCount: files.length };
}

async function runChecks(files: readonly string[], spawn: Spawn) {
	const fmt = await spawn(
		["bun", "fmt", "--no-script", "--check", "--no-error-on-unmatched-pattern", ...files],
		"inherit"
	);

	if (fmt.exitCode !== 0)
		return { exitCode: fmt.exitCode, failedStep: "fmt", stdout: "", stderr: "" };

	const sources = files.filter((file) => isSource(file));

	if (sources.length === 0) return { exitCode: 0, failedStep: null, stdout: "", stderr: "" };

	const lint = await spawn(
		["bun", "lint", "--type-aware", "--no-error-on-unmatched-pattern", ...sources],
		"inherit"
	);

	if (lint.exitCode !== 0)
		return { exitCode: lint.exitCode, failedStep: "lint", stdout: "", stderr: "" };

	return runSourceGates(sources, spawn);
}

async function runSourceGates(files: readonly string[], spawn: Spawn) {
	const dir = await mkdtemp(join(tmpdir(), "stepdown-files-"));

	try {
		const stepdownFiles = files.filter((file) => !isViolationCorpus(file));

		if (stepdownFiles.length > 0) {
			const stepdownList = join(dir, "stepdown-files.txt");

			await Bun.write(stepdownList, `${stepdownFiles.join("\n")}\n`);

			const stepdown = await spawn(
				["bun", "src/cli.ts", "analyze", "--files-from", stepdownList],
				"inherit"
			);

			if (stepdown.exitCode !== 0)
				return { exitCode: stepdown.exitCode, failedStep: "stepdown", stdout: "", stderr: "" };
		}

		const list = join(dir, "files.txt");

		await Bun.write(list, `${files.join("\n")}\n`);

		const rules = await spawn(["rule-validator", "--files-from", list], "inherit");

		if (rules.exitCode !== 0)
			return { exitCode: rules.exitCode, failedStep: "rule-validator", stdout: "", stderr: "" };

		return { exitCode: 0, failedStep: null, stdout: "", stderr: "" };
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

function isViolationCorpus(file: string) {
	return file.startsWith("fixtures/");
}

export function stagedWithUnstagedEdits(porcelain: string) {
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

function porcelainPath(row: string) {
	const rest = row.slice(3);
	const arrow = rest.lastIndexOf(" -> ");
	const raw = arrow >= 0 ? rest.slice(arrow + 4) : rest;

	return unquoteGitPath(raw.trim());
}

function unquoteGitPath(path: string) {
	if (path.length >= 2 && path.startsWith('"') && path.endsWith('"')) {
		return path.slice(1, -1).replaceAll('\\"', '"').replaceAll("\\\\", "\\");
	}

	return path;
}

function partialMessage(paths: readonly string[]) {
	const listed = paths.map((path) => `  ${path}`).join("\n");

	return `pre-commit: staged files also have unstaged edits:\n${listed}\nStage or stash those edits before committing.\n`;
}

function textLines(text: string) {
	const lines: string[] = [];

	for (const line of text.split("\n")) {
		const stripped = line.endsWith("\r") ? line.slice(0, -1) : line;

		if (stripped.length > 0) lines.push(stripped);
	}

	return lines;
}

function isSource(file: string) {
	return SOURCE_EXT.test(file);
}
