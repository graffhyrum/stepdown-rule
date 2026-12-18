import { Option } from "commander";

export const reportOption = new Option("--report <format>", "structured report format (json)");

export const baselineOption = new Option(
	"--baseline <path>",
	"path to the violation baseline file"
);

export const updateBaselineOption = new Option(
	"--update-baseline",
	"shrink stored baseline counts after a clean run"
);

export const seedOption = new Option(
	"--seed",
	"create a baseline from the current violation counts (full scan)"
);
