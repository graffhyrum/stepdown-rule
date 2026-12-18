import { promises as fs } from "node:fs";
import path from "node:path";
import { normalizeBaselineKey, UsageError } from "../scan/path-key";
import { pathExists } from "../scan/read-inputs";
import { BASELINE_VERSION, type BaselineDocument } from "../types/baseline";
import { serializeBaseline } from "./model";

export const DEFAULT_BASELINE_PATH = ".quality/stepdown-rule-baseline.json";

export async function writeBaselineIfChanged(baselinePath: string, doc: BaselineDocument) {
	const next = serializeBaseline(doc);
	let previous = "";

	try {
		previous = await Bun.file(baselinePath).text();
	} catch {
		previous = "";
	}

	if (previous === next) return;

	await fs.mkdir(path.dirname(baselinePath), { recursive: true });

	await Bun.write(baselinePath, next);
}

export async function readBaselineFile(baselinePath: string) {
	try {
		await fs.access(baselinePath);
	} catch {
		return null;
	}

	const raw = await Bun.file(baselinePath).text();

	if (raw.startsWith("\uFEFF")) {
		throw new UsageError("baseline file: UTF-8 BOM is not allowed");
	}

	let parsed: unknown;

	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new UsageError("baseline file: invalid JSON");
	}

	return validateBaselineDocument(parsed);
}

function validateBaselineDocument(value: unknown) {
	if (!value || typeof value !== "object") {
		throw new UsageError("baseline file: invalid shape");
	}

	const doc = value as Record<string, unknown>;

	if (doc.version !== BASELINE_VERSION) {
		throw new UsageError("baseline file: unsupported version");
	}

	if (!doc.files || typeof doc.files !== "object" || Array.isArray(doc.files)) {
		throw new UsageError("baseline file: invalid files map");
	}

	const files: Record<string, number> = {};

	for (const [key, count] of Object.entries(doc.files as Record<string, unknown>)) {
		try {
			normalizeBaselineKey(key);
		} catch {
			throw new UsageError(`baseline file: invalid key ${key}`);
		}

		if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
			throw new UsageError(`baseline file: invalid count for ${key}`);
		}

		if (count > 0) files[key] = count;
	}

	return { version: BASELINE_VERSION, files };
}

export async function assertBaselineAbsent(baselinePath: string) {
	if (await pathExists(baselinePath)) {
		throw new UsageError("baseline file already exists");
	}
}

export function assertBaselinePresent(
	baseline: BaselineDocument | null
): asserts baseline is BaselineDocument {
	if (!baseline) {
		throw new UsageError("baseline file missing; run a full scan with --seed first");
	}
}
