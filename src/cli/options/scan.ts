import { Argument, Option } from "commander";

export const patternsArgument = new Argument(
	"[patterns...]",
	'File patterns to analyze; omit for full scan (default discovery: "src/**/*.ts")'
);

export const ignoreOption = new Option(
	"--ignore <patterns...>",
	"Glob patterns to exclude from analysis (e.g. 'dist/**' '**/*.test.ts')"
);
