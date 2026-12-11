import { Option } from "commander";

export const dryRunOption = new Option(
	"--dry-run",
	"Preview changes without writing files",
).default(false);
