const STEPS = [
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

async function main(): Promise<number> {
	for (const [index, step] of STEPS.entries()) {
		const code = await runStep(index, step.label, step.argv);
		if (code !== 0) return code;
	}
	process.stderr.write(`vet: ${STEPS.length}/${STEPS.length} steps ok\n`);
	return 0;
}

async function runStep(index: number, label: string, argv: readonly string[]): Promise<number> {
	const position = `${index + 1}/${STEPS.length}`;
	process.stderr.write(`vet: [${position}] ${label}\n`);
	const proc = Bun.spawn([...argv], {
		stdout: "inherit",
		stderr: "inherit",
		stdin: "inherit",
	});
	const code = await proc.exited;
	if (code !== 0) {
		process.stderr.write(`vet: [${position}] ${label} failed (exit ${code})\n`);
		return code;
	}
	process.stderr.write(`vet: [${position}] ${label} ok\n`);
	return 0;
}
