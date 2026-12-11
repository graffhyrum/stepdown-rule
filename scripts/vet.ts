export const STEPS = [
	{ label: "fmt", argv: ["bun", "run", "fmt"] },
	{ label: "audit", argv: ["bun", "audit"] },
	{ label: "typecheck", argv: ["bun", "run", "typecheck"] },
	{ label: "lint", argv: ["bun", "lint", "--type-aware"] },
	{ label: "test", argv: ["bun", "run", "test:coverage"] },
	{ label: "stepdown", argv: ["bun", "run", "stepdown"] },
	{ label: "rule-validator", argv: ["bun", "run", "rule-validator"] },
	{ label: "crap4ts", argv: ["bun", "run", "crap4ts"] },
	{ label: "deslop", argv: ["bun", "run", "deslop"] },
	{ label: "mutate4ts", argv: ["bun", "run", "mutate4ts"] },
] as const;

if (import.meta.main) {
	process.exit(await main());
}

export async function main(options: VetOptions = {}): Promise<number> {
	const args = options.args ?? (import.meta.main ? process.argv.slice(2) : []);
	const writeOut = options.stdout ?? ((text: string) => process.stdout.write(text));
	const writeErr = options.stderr ?? ((text: string) => process.stderr.write(text));
	const parsed = parseArgs(args);
	if (!parsed.ok) {
		writeErr(`vet: ${parsed.message}\n`);
		writeErr("vet: run with --help for usage\n");
		return 2;
	}
	if (parsed.help) {
		writeOut(helpText());
		return 0;
	}
	const spawn = options.spawn ?? defaultSpawn;
	for (const [index, step] of STEPS.entries()) {
		const code = await runStep(index, step.label, step.argv, parsed.quiet, spawn, writeErr);
		if (code !== 0) return code;
	}
	if (!parsed.quiet) writeErr(`vet: ${STEPS.length}/${STEPS.length} steps ok\n`);
	return 0;
}

function parseArgs(args: readonly string[]): ParsedArgs {
	let help = false;
	let quiet = false;
	for (const arg of args) {
		if (arg === "--help" || arg === "-h") {
			help = true;
			continue;
		}
		if (arg === "--quiet") {
			quiet = true;
			continue;
		}
		return { ok: false, message: `unknown argument ${arg}` };
	}
	return { ok: true, help, quiet };
}

function helpText(): string {
	const lines = [
		"vet — check-only 10-step quality gate",
		"",
		"Usage:",
		"  bun run vet [--quiet]",
		"  bun run vet --help",
		"",
		"Steps, in order:",
		...STEPS.map((step, index) => `  ${index + 1}. ${step.label}`),
		"",
		"--quiet suppresses the per-step progress lines.",
		"",
	];
	return `${lines.join("\n")}\n`;
}

async function runStep(
	index: number,
	label: string,
	argv: readonly string[],
	quiet: boolean,
	spawn: (argv: readonly string[]) => Promise<number>,
	writeErr: (text: string) => void,
): Promise<number> {
	const position = `${index + 1}/${STEPS.length}`;
	if (!quiet) writeErr(`vet: [${position}] ${label}\n`);
	const code = await spawn([...argv]);
	if (code !== 0) {
		writeErr(`vet: [${position}] ${label} failed (exit ${code})\n`);
		return code;
	}
	if (!quiet) writeErr(`vet: [${position}] ${label} ok\n`);
	return 0;
}

async function defaultSpawn(argv: readonly string[]): Promise<number> {
	const proc = Bun.spawn([...argv], {
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit",
	});
	return proc.exited;
}

type ParsedArgs =
	| { readonly ok: false; readonly message: string }
	| { readonly ok: true; readonly help: boolean; readonly quiet: boolean };

type VetOptions = {
	readonly args?: readonly string[];
	readonly spawn?: (argv: readonly string[]) => Promise<number>;
	readonly stdout?: (text: string) => void;
	readonly stderr?: (text: string) => void;
};
