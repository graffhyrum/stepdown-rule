import { Option } from "commander";

export const filesFromOption = new Option(
	"--files-from <path>",
	"newline-separated paths, or - for stdin"
);

export const renamesFromOption = new Option(
	"--renames-from <path>",
	"from<TAB>to rename map for baseline carry"
);

export function makeFilesOption() {
	return new Option("--files <path>", "path to include in a scoped run (repeatable)").argParser(
		collectPaths
	);
}

function collectPaths(value: string, previous: string[]) {
	return previous.concat([value]);
}
