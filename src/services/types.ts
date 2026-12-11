import type { SourceFile } from "typescript";

export interface FileServiceOptions {
	ignore?: string[];
}

export interface ParsedFile {
	sourceFile: SourceFile;
	filePath: string;
	content: string;
}

export interface IFileService {
	resolveFiles(patterns: string[]): Promise<string[]>;
	parseFile(filePath: string): Promise<ParsedFile>;
	parseContent(content: string, filePath: string): ParsedFile;
	writeFile(filePath: string, content: string): Promise<void>;
	readFile(filePath: string): Promise<string>;
}

export function readOwned_src_services_types<T extends object, K extends keyof T>(
	value: T,
	key: K,
): T[K] {
	return value[key];
}
