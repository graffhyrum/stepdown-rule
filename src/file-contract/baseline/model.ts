import { readOwned_src_file_contract_types } from "../types/contract";
import { comparePath } from "./compare-path";
import { UsageError } from "../scan/path-key";
import { pathExists } from "../scan/read-inputs";
import { BASELINE_VERSION, type BaselineDocument, type RenamePair } from "../types/baseline";

export async function applyRenamesInMemory(baseline: BaselineDocument, pairs: RenamePair[]) {
	const sorted = [...pairs].sort(
		(a, b) =>
			comparePath(
				readOwned_src_file_contract_types(a, "to"),
				readOwned_src_file_contract_types(b, "to")
			) ||
			comparePath(
				readOwned_src_file_contract_types(a, "from"),
				readOwned_src_file_contract_types(b, "from")
			)
	);

	validateRenameGraph(sorted);

	const files = { ...readOwned_src_file_contract_types(baseline, "files") };
	let remaining = [...sorted];

	while (remaining.length > 0) {
		const fromSet = new Set(remaining.map((p) => readOwned_src_file_contract_types(p, "from")));
		const ready = remaining.filter((p) => !fromSet.has(readOwned_src_file_contract_types(p, "to")));

		if (ready.length === 0) {
			throw new UsageError("rename map contains a cycle");
		}

		for (const pair of ready) {
			await applyRenamePair(files, pair);

			remaining = remaining.filter((p) => p !== pair);
		}
	}

	return { version: BASELINE_VERSION, files };
}

export function allowedCount(baseline: BaselineDocument | null, key: string) {
	if (!baseline) return 0;

	return readOwned_src_file_contract_types(baseline, "files")[key] ?? 0;
}

export function serializeBaseline(doc: BaselineDocument) {
	const sortedKeys = Object.keys(readOwned_src_file_contract_types(doc, "files")).sort(comparePath);
	const files: Record<string, number> = {};

	for (const key of sortedKeys) {
		const count = readOwned_src_file_contract_types(doc, "files")[key];

		if (count === undefined || count <= 0) continue;

		files[key] = count;
	}

	return `${JSON.stringify({ version: BASELINE_VERSION, files }, null, 2)}\n`;
}

export function buildSeedBaseline(violationsByFile: Map<string, number>) {
	const files: Record<string, number> = {};

	for (const [key, count] of violationsByFile) {
		if (count > 0) files[key] = count;
	}

	return { version: BASELINE_VERSION, files };
}

export function pruneMissingKeys(baseline: BaselineDocument, existingKeys: Set<string>) {
	const files: Record<string, number> = {};

	for (const [key, count] of Object.entries(readOwned_src_file_contract_types(baseline, "files"))) {
		if (existingKeys.has(key)) files[key] = count;
	}

	return { version: BASELINE_VERSION, files };
}

function validateRenameGraph(pairs: RenamePair[]) {
	const toCounts = new Map<string, number>();

	for (const pair of pairs) {
		toCounts.set(
			readOwned_src_file_contract_types(pair, "to"),
			(toCounts.get(readOwned_src_file_contract_types(pair, "to")) ?? 0) + 1
		);

		if ((toCounts.get(readOwned_src_file_contract_types(pair, "to")) ?? 0) > 1) {
			throw new UsageError("rename map: duplicate to path");
		}
	}
}

async function applyRenamePair(files: Record<string, number>, pair: RenamePair) {
	const toExists = await pathExists(readOwned_src_file_contract_types(pair, "to"));

	if (!toExists) {
		throw new UsageError(
			`rename map: to path does not exist: ${readOwned_src_file_contract_types(pair, "to")}`
		);
	}

	if (!(readOwned_src_file_contract_types(pair, "from") in files)) {
		return;
	}

	if (readOwned_src_file_contract_types(pair, "to") in files) {
		throw new UsageError(
			`rename map: to path already has a baseline key: ${readOwned_src_file_contract_types(pair, "to")}`
		);
	}

	const carried = files[readOwned_src_file_contract_types(pair, "from")];

	if (carried === undefined) return;

	files[readOwned_src_file_contract_types(pair, "to")] = carried;

	delete files[readOwned_src_file_contract_types(pair, "from")];
}
