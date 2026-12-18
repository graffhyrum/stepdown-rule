import { resolve, sep } from "node:path";

export const RUNS_DIR = ".doctor/runs";

export function isPathAllowed(targetPath: string, allowedRoots: string[]) {
	const abs = resolve(targetPath);

	return allowedRoots.some((root) => {
		const r = resolve(root);

		return abs === r || abs.startsWith(r + sep);
	});
}
