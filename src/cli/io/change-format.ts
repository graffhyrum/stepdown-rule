import type { FixChanges } from "../../engine/types/fixes";
import { readOwned_src_engine_types } from "../../engine/types/access";

export function formatFixChanges(changes: FixChanges) {
	const parts: string[] = [];
	const functions = readOwned_src_engine_types(changes, "functionsReordered");
	const statements = readOwned_src_engine_types(changes, "statementsMoved");

	if (functions > 0) parts.push(`${functions} function${functions === 1 ? "" : "s"} reordered`);

	if (statements > 0) parts.push(`${statements} statement${statements === 1 ? "" : "s"} moved`);

	return parts.join(", ");
}
