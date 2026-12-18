import { readOwned_src_engine_types } from "../../../engine/types/access";
import type { FixChanges, FixResult } from "../../../engine/types/fixes";
import { formatFixChanges } from "../change-format";
import { boundedPreview } from "./text";

export interface AgentsFixResult {
	file: string;
	fixed: boolean;
	changes: FixChanges;
	summary: string;
	errors: string[];
	preview?: string;
	originalContent?: string;
	fixedContent?: string;
}

export function toAgentsFixResults(
	results: FixResult[],
	options: {
		dryRun: boolean;
		includeContent: boolean;
	}
) {
	return results.map((r) => {
		const changes = readOwned_src_engine_types(r, "changes");

		const base: AgentsFixResult = {
			file: readOwned_src_engine_types(r, "file"),
			fixed: readOwned_src_engine_types(r, "fixed"),
			changes,
			summary: formatFixChanges(changes),
			errors: readOwned_src_engine_types(r, "errors")
		};

		if (
			options.dryRun &&
			readOwned_src_engine_types(r, "fixed") &&
			readOwned_src_engine_types(r, "originalContent") !==
				readOwned_src_engine_types(r, "fixedContent")
		) {
			base.preview = boundedPreview(
				readOwned_src_engine_types(r, "originalContent"),
				readOwned_src_engine_types(r, "fixedContent")
			);
		}

		if (options.includeContent) {
			base.originalContent = readOwned_src_engine_types(r, "originalContent");
			base.fixedContent = readOwned_src_engine_types(r, "fixedContent");
		}

		return base;
	});
}

export function countFixSummary(results: AgentsFixResult[]) {
	let fixed = 0;
	let failed = 0;

	for (const r of results) {
		if (r.errors.length > 0) failed += 1;
		else if (r.fixed) fixed += 1;
	}

	return { files: results.length, fixed, failed };
}

/** Fix command fails only when a result carries errors; clean no-ops are success. */
export function fixResultsIndicateFailure(results: FixResult[]) {
	return results.some((r) => readOwned_src_engine_types(r, "errors").length > 0);
}
