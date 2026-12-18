import { Option } from "commander";

export const configOption = new Option(
	"--config <file>",
	"Path to a .stepdownrc.json config file; CLI flags override file values"
).default(".stepdownrc.json");

export const rulesOption = new Option(
	"--rules <ids>",
	"Comma-separated subset of rules to run: 'stepdown' (caller-before-callee at module scope), 'nested' (logic-before-nested-functions inside a body); omit to run all"
);
