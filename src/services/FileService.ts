import { readOwned_src_services_types } from "./types";
import { lstat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { glob } from "glob";
import { minimatch } from "minimatch";

import { withAsyncSpan, withSpan, type ExecutionObserver } from "./instrumentation";
import { parseContent as parseContentCommon, toPosixPath } from "./file-service-common";
import type { FileServiceOptions, IFileService } from "./types";

const IGNORED_DIRS = ["node_modules", "dist", "coverage"];

export class FileService implements IFileService {
	private readonly ignore: string[];
	private readonly observer: ExecutionObserver | undefined;

	constructor(options: FileServiceOptions = {}, observer?: ExecutionObserver) {
		this.ignore = readOwned_src_services_types(options, "ignore") ?? [];
		this.observer = observer;
	}

	async resolveFiles(patterns: string[]) {
		return await withAsyncSpan(this.observer, { name: "resolve_files" }, async () => {
			const expanded = await Promise.all(patterns.map(normalizePattern));

			const builtInIgnore = buildIgnore();

			const results = await Promise.all(
				expanded.map((p) => glob(p, { ignore: builtInIgnore, windowsPathsNoEscape: true }))
			);

			const unique = [...new Set(results.flat().map(toPosixPath))].sort((a, b) =>
				a.localeCompare(b)
			);

			// WARNING: glob ignore skips trees for relative patterns; the post-filter covers absolute Windows paths.
			return applyIgnore(unique, [...builtInIgnore, ...this.ignore]);
		});
	}

	async parseFile(filePath: string) {
		const content = await this.readFile(filePath);

		return this.parseContent(content, filePath);
	}

	parseContent(content: string, filePath: string) {
		return withSpan(this.observer, { name: "parse_content" }, () =>
			parseContentCommon(content, filePath)
		);
	}

	async readFile(filePath: string) {
		return await withAsyncSpan(
			this.observer,
			{ name: "read_file" },
			async () => await Bun.file(filePath).text()
		);
	}

	async writeFile(filePath: string, content: string) {
		assertWriteSafe(filePath);

		await Bun.write(filePath, content);
	}
}

function applyIgnore(paths: string[], patterns: string[]) {
	if (patterns.length === 0) return paths;

	const normalized = patterns.map(toPosixPath);

	return paths.filter((p) => !normalized.some((pat) => minimatch(p, pat, { matchBase: true })));
}

async function normalizePattern(pattern: string) {
	try {
		const stat = await lstat(pattern);

		if (stat.isDirectory()) {
			const normalized = toPosixPath(pattern);
			const trailing = normalized.endsWith("/") ? "" : "/";

			return `${normalized}${trailing}**/*.ts`;
		}
	} catch (error) {
		if (!isEnoent(error)) throw error;
	}

	return toPosixPath(pattern);
}

function isEnoent(error: unknown) {
	if (typeof error !== "object" || error === null || !("code" in error)) {
		return false;
	}

	return error.code === "ENOENT";
}

function buildIgnore() {
	return [...IGNORED_DIRS.map((d) => `**/${d}/**`), "**/*.d.ts"];
}

function assertWriteSafe(filePath: string) {
	const segments = new Set(resolve(filePath).split(sep));

	if (segments.has("node_modules") || segments.has(".git")) {
		throw new Error(`Refusing to write to protected path: ${filePath}`);
	}
}
