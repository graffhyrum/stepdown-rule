import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PARITY_CONFIG = "tests/oxlint-parity.json";
const PLUGIN_RULE = /^stepdown-rule\((stepdown|nested)\)$/;
const CLEAN_GLOBS = [
	"src/**/*.ts",
	"quality-gate/**/*.ts",
	"git-hooks/**/*.ts",
	"mutation-testing/**/*.ts",
	"distribution/**/*.ts",
	"tests/**/*.ts",
	"test-support/**/*.ts"
];

interface CommandResult {
	readonly exitCode: number;

	readonly stdout: string;

	readonly stderr: string;
}

interface LintDiagnostic {
	readonly code: string;

	readonly filename: string;

	readonly labels: ReadonlyArray<{ readonly span: { readonly line: number } }>;
}

interface LintReport {
	readonly diagnostics: LintDiagnostic[];
}

interface AnalyzerResult {
	readonly file: string;

	readonly violations: ReadonlyArray<{ readonly file: string; readonly callSite: { readonly line: number } }>;

	readonly nestedFunctionViolations: ReadonlyArray<{
		readonly file: string;

		readonly nested: { readonly position: { readonly line: number } };
	}>;
}

async function compareOnTargets(targets: readonly string[]) {
	const lint = await runCommand([
		"bun",
		"lint",
		"--no-script",
		"--config",
		PARITY_CONFIG,
		"--format",
		"json",
		...targets
	]);

	const analyze = await runCommand(["bun", "src/cli.ts", "analyze", "--json", ...targets]);

	const plugin = normalizePlugin(JSON.parse(lint.stdout) satisfies LintReport);

	const baseline = normalizeAnalyzer(JSON.parse(analyze.stdout) satisfies AnalyzerResult[]);

	return { plugin, baseline, lint };
}

async function runCommand(argv: readonly string[]): Promise<CommandResult> {
	const proc = Bun.spawn([...argv], { stdout: "pipe", stderr: "pipe" });

	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited
	]);

	return { exitCode, stdout, stderr };
}

function normalizePlugin(report: LintReport) {
	const findings = new Set<string>();

	for (const diagnostic of report.diagnostics) {
		const match = PLUGIN_RULE.exec(diagnostic.code);

		const line = diagnostic.labels[0]?.span.line;

		if (match?.[1] !== undefined && line !== undefined) {
			findings.add(`${diagnostic.filename}:${line}:${match[1]}`);
		}
	}

	return findings;
}

function normalizeAnalyzer(results: readonly AnalyzerResult[]) {
	const findings = new Set<string>();

	for (const result of results) {
		for (const violation of result.violations) {
			findings.add(`${violation.file}:${violation.callSite.line}:stepdown`);
		}

		for (const violation of result.nestedFunctionViolations) {
			findings.add(`${violation.file}:${violation.nested.position.line}:nested`);
		}
	}

	return findings;
}

describe("oxlint stepdown plugin parity", () => {
	test("matches the TypeScript analyzer on every fixture", async () => {
		const { plugin, baseline } = await compareOnTargets(["fixtures/*.ts"]);

		expect([...baseline].sort()).toEqual([...plugin].sort());

		expect(plugin.size).toBe(29);
	});

	test("matches the TypeScript analyzer on the clean self-gate", async () => {
		const { plugin, baseline } = await compareOnTargets(CLEAN_GLOBS);

		expect([...baseline].sort()).toEqual([...plugin].sort());

		expect(plugin.size).toBe(0);
	});

	test("reports an injected stepdown violation so a missing plugin load fails", async () => {
		const dir = await mkdtemp(join(tmpdir(), "stepdown-parity-"));

		try {
			const probe = join(dir, "violation.ts");

			await Bun.write(
				probe,
				"function callee() {\n\treturn 1;\n}\n\nfunction caller() {\n\treturn callee();\n}\n"
			);

			const result = await runCommand([
				"bun",
				"lint",
				"--no-script",
				"--config",
				PARITY_CONFIG,
				"--format",
				"json",
				probe
			]);

			const findings = [...normalizePlugin(JSON.parse(result.stdout) satisfies LintReport)];

			expect(findings).toEqual([`${probe}:6:stepdown`]);

			expect(result.exitCode).toBe(1);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
});
