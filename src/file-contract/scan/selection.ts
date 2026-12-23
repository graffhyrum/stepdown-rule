import type { IFileService } from "../../services/types";
import { toPosixPath } from "../../services/file-service-common";
import { comparePath, normalizeBaselineKey } from "./path-key";
import { pathExists } from "./read-inputs";

const DEFAULT_SCAN_PATTERN = "src/**/*.ts";
const EXPLICIT_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts"] as const;

type SelectionMode = "full" | "scoped";

export type FileSelection = {
	mode: SelectionMode;
	patterns: string[];
	scopedKeys: string[];
	legacyPatternsPresent: boolean;
	/** Legacy patterns were given but glob expansion found no paths. */
	legacyExpandedEmpty: boolean;
};

export type TargetingInputs = {
	filesFlags: string[];
	filesFromPresent: boolean;
	filesFromEmpty: boolean;
	legacyPatternsPresent: boolean;
	legacyPatterns: string[];
};

export async function buildFileSelection(
	inputs: TargetingInputs,
	literalPaths: string[],
	fileService: IFileService
) {
	const mode = resolveSelectionMode(inputs);

	if (mode === "full") {
		return {
			mode,
			patterns: [DEFAULT_SCAN_PATTERN],
			scopedKeys: [],
			legacyPatternsPresent: false,
			legacyExpandedEmpty: false
		} satisfies FileSelection;
	}

	const raw = new Set<string>(literalPaths.map((p) => normalizeBaselineKey(p)));
	let legacyExpandedEmpty = false;

	if (inputs.legacyPatternsPresent && inputs.legacyPatterns.length > 0) {
		const expanded = await fileService.resolveFiles(inputs.legacyPatterns);

		if (expanded.length === 0 && literalPaths.length === 0) {
			legacyExpandedEmpty = true;
		}

		for (const file of expanded) {
			raw.add(normalizeBaselineKey(file));
		}
	}

	const scopedKeys = await filterScopedKeys([...raw].sort(comparePath));

	return {
		mode: "scoped",
		patterns: inputs.legacyPatterns.length > 0 ? inputs.legacyPatterns : [DEFAULT_SCAN_PATTERN],
		scopedKeys,
		legacyPatternsPresent: inputs.legacyPatternsPresent,
		legacyExpandedEmpty
	} satisfies FileSelection;
}

export function resolveSelectionMode(inputs: TargetingInputs) {
	const hasFiles = inputs.filesFlags.length > 0;
	const hasLegacy = inputs.legacyPatternsPresent;
	const hasFilesFrom = inputs.filesFromPresent;

	if (!hasFiles && !hasFilesFrom && !hasLegacy) {
		return "full";
	}

	if (hasFilesFrom && !hasFiles && !hasLegacy && inputs.filesFromEmpty) {
		return "full";
	}

	return "scoped";
}

export async function discoverFullScanKeys(patterns: string[], fileService: IFileService) {
	const files = await fileService.resolveFiles(patterns);

	return files.map((f) => normalizeBaselineKey(f));
}

export function readOwned_src_file_contract_scan_selection<T extends object, K extends keyof T>(
	value: T,
	key: K
) {
	return value[key];
}

async function filterScopedKeys(keys: string[]) {
	const out: string[] = [];

	for (const key of keys) {
		if (!shouldProcessExplicitListFile(key)) continue;

		if (!(await pathExists(key))) continue;

		out.push(key);
	}

	return out;
}

function shouldProcessExplicitListFile(file: string, excludeName = "stepdown-rule") {
	return hasExplicitListExtension(file) && !isSelfPath(file, excludeName);
}

function hasExplicitListExtension(filePath: string) {
	return EXPLICIT_EXTENSIONS.some((ext) => filePath.endsWith(ext));
}

function isSelfPath(file: string, excludeName: string) {
	const segments = toPosixPath(file).split("/");

	return segments.some((s) => s === excludeName || s.startsWith(`${excludeName}.`));
}
