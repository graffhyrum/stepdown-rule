import type { IFileService } from "../../../services/types";
import type { ResolvePatternsResult } from "./prepare";

export async function resolvePatterns(fileService: IFileService, patterns: string[]) {
	const files = await fileService.resolveFiles(patterns);

	if (files.length === 0) {
		const result: ResolvePatternsResult = {
			error: {
				code: "NO_FILES",
				message: `No files matched: ${patterns.join(", ")}`,
				hint: "Quote globs for the shell, e.g. 'src/**/*.ts'. Check --ignore patterns."
			}
		};

		return result;
	}

	const result: ResolvePatternsResult = { files };

	return result;
}
