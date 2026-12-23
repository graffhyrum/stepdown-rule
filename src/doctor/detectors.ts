import { readOwned_src_doctor_types } from "./support/types";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../services/config/loader";
import { FileService } from "../services/FileService";
import type { DoctorOptions, Finding } from "./support/types";

export interface DetectContext {
	cwd: string;
	patterns: string[];
	only?: string[];
	quick: boolean;
	online: boolean;
}

const RUNS_DIR = ".doctor/runs";

export async function runHealth(options: DoctorOptions) {
	const findings = await detectAll({
		cwd: process.cwd(),
		patterns: ["src/**/*.ts"],
		quick: true,
		online: readOwned_src_doctor_types(options, "online")
	});

	const unhealthy = findings.some(isBlockingSeverity);

	console.log(unhealthy ? `unhealthy: ${findings.length} findings` : "healthy");

	return unhealthy ? 1 : 0;
}

function isBlockingSeverity(finding: Finding) {
	const severity = readOwned_src_doctor_types(finding, "severity");

	return severity === "high" || severity === "critical";
}

export async function detectAll(ctx: DetectContext) {
	const findings: Finding[] = [];
	let nodeModulesExists = false;

	try {
		nodeModulesExists = statSync(resolve(ctx.cwd, "node_modules")).isDirectory();
	} catch {
		nodeModulesExists = false;
	}

	if (!nodeModulesExists) {
		findings.push({
			id: makeId("node_modules_missing", findings.length),
			fmId: "node_modules_missing",
			severity: "high",
			subsystem: "dependencies",
			title: "node_modules directory is missing",
			detail: "Dependencies are not installed; the CLI cannot run.",
			fixable: false,
			fixHint: "Run 'bun install' (or 'npm install') in the project root."
		});
	}

	if (!(await Bun.file(resolve(ctx.cwd, "dist", "cli.js")).exists())) {
		findings.push({
			id: makeId("build_artifact_missing", findings.length),
			fmId: "build_artifact_missing",
			severity: "medium",
			subsystem: "build",
			title: "dist/cli.js is missing",
			detail: "The compiled CLI entry point is absent; 'bun run build' has not been run.",
			fixable: false,
			fixHint: "Run 'bun run build'."
		});
	}

	let configError: string | null = null;

	try {
		await loadConfig(".stepdownrc.json");
	} catch (e) {
		configError = e instanceof Error ? e.message : String(e);
	}

	const configPath = resolve(ctx.cwd, ".stepdownrc.json");

	if ((await Bun.file(configPath).exists()) && configError) {
		findings.push({
			id: makeId("config_invalid", findings.length),
			fmId: "config_invalid",
			severity: "high",
			subsystem: "config",
			title: "Invalid .stepdownrc.json",
			detail: configError,
			evidence: configPath,
			fixable: false,
			fixHint: "Fix the JSON or schema errors in .stepdownrc.json."
		});
	}

	const gitignorePath = resolve(ctx.cwd, ".gitignore");
	let gitignoreContent = "";

	if (await Bun.file(gitignorePath).exists()) {
		gitignoreContent = await Bun.file(gitignorePath).text();
	}

	if (!gitignoreContent.includes(".doctor/")) {
		findings.push({
			id: makeId("gitignore_doctor_missing", findings.length),
			fmId: "gitignore_doctor_missing",
			severity: "medium",
			subsystem: "vcs",
			title: ".doctor/ is not gitignored",
			detail: "Per-run doctor artifacts would be committed unless .doctor/ is ignored.",
			evidence: gitignorePath,
			fixable: true,
			fixHint: "Append '.doctor/' to .gitignore."
		});
	}

	if (!ctx.quick) {
		await scanSourceFiles(ctx, findings);
	}

	let staleRunsDirExists = false;

	try {
		staleRunsDirExists = statSync(resolve(ctx.cwd, RUNS_DIR)).isDirectory();
	} catch {
		staleRunsDirExists = false;
	}

	if (staleRunsDirExists) {
		const { readdirSync } = await import("node:fs");

		const runs = readdirSync(resolve(ctx.cwd, RUNS_DIR));

		if (runs.length > 20) {
			findings.push({
				id: makeId("stale_runs", findings.length),
				fmId: "stale_runs",
				severity: "low",
				subsystem: "doctor",
				title: "Many stale doctor runs accumulate",
				detail: `${runs.length} runs in .doctor/runs/.`,
				fixable: true,
				fixHint: "Run 'stepdown-rule doctor gc --before <date> --yes'."
			});
		}
	}

	if (ctx.only && ctx.only.length > 0) {
		const only = ctx.only;

		return findings.filter(
			(f) =>
				only.includes(readOwned_src_doctor_types(f, "subsystem")) ||
				only.includes(readOwned_src_doctor_types(f, "fmId"))
		);
	}

	return findings;
}

async function scanSourceFiles(ctx: DetectContext, findings: Finding[]) {
	const fs = new FileService();

	let files: string[];

	try {
		files = await fs.resolveFiles(ctx.patterns);
	} catch (e) {
		findings.push({
			id: makeId("file_resolution_error", findings.length),
			fmId: "file_resolution_error",
			severity: "high",
			subsystem: "files",
			title: "File resolution failed",
			detail: e instanceof Error ? e.message : String(e),
			fixable: false
		});

		return;
	}

	if (files.length === 0) {
		findings.push({
			id: makeId("no_files_matched", findings.length),
			fmId: "no_files_matched",
			severity: "medium",
			subsystem: "files",
			title: "No files matched the given patterns",
			detail: `Patterns: ${ctx.patterns.join(", ")}`,
			fixable: false,
			fixHint: "Quote globs for the shell, e.g. 'src/**/*.ts'."
		});
	}

	for (const f of files.slice(0, 50)) {
		try {
			await fs.parseFile(f);
		} catch (e) {
			findings.push({
				id: makeId("parse_error", findings.length),
				fmId: "parse_error",
				severity: "high",
				subsystem: "files",
				title: `Failed to parse ${f}`,
				detail: e instanceof Error ? e.message : String(e),
				evidence: f,
				fixable: false
			});
		}
	}
}

function makeId(fmId: string, idx: number) {
	return `${fmId}-${idx}`;
}
