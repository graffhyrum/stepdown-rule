import { Option } from "commander";

export const jsonOption = new Option(
	"--json",
	"Emit machine-readable JSON instead of human-readable text; useful for editor integrations (alias for --format json)"
).default(false);

export const formatOption = new Option(
	"--format <format>",
	"Output presentation: human (default), json, or agents"
).choices(["human", "json", "agents"]);

export const verboseOption = new Option(
	"-v, --verbose",
	"Include circular-dependency warnings in human-readable output"
).default(false);
