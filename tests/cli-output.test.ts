import { expect, test } from "bun:test";
import { countAnalysisSummary } from "../src/cli/io/output/analyze";
import { boundedPreview, ruleDescription } from "../src/cli/io/output/text";
import { exitCodeFromErrors } from "../src/cli/io/output/exit";
import { fixResultsIndicateFailure, toAgentsFixResults } from "../src/cli/io/output/results";
import { ExitConfig, ExitInternal, ExitNoFiles, ExitUsage } from "../src/engine/rules/shared/exit-codes";
import { createHumanReporter } from "../src/cli/reporter";
import type { AnalysisResult } from "../src/engine/types/violations";
import type { FixResult } from "../src/index";
import { withCapturedIo } from "../test-support/cli-harness.test-utils";

function fixResult(partial: Partial<FixResult>): FixResult {
	return {
		file: "x.ts",
		fixed: false,
		originalContent: "a",
		fixedContent: "a",
		changes: { functionsReordered: 0, statementsMoved: 0 },
		errors: [],
		...partial,
	};
}

function analysisResult(partial: Partial<AnalysisResult> = {}): AnalysisResult {
	return {
		file: "x.ts",
		violations: [],
		nestedFunctionViolations: [],
		circularDependencies: [],
		totalFunctions: 0,
		dependencyGraph: new Map(),
		...partial,
	};
}

const sampleViolation = {
	kind: "stepdown" as const,
	function: {
		name: "high",
		kind: "declaration" as const,
		position: { line: 2, column: 1, start: 0, end: 1 },
		isExported: false,
		parentFunction: null,
	},
	dependency: {
		name: "low",
		kind: "declaration" as const,
		position: { line: 1, column: 1, start: 0, end: 1 },
		isExported: false,
		parentFunction: null,
	},
	message: "Stepdown violation: high calls low which appears above it",
	callSite: { line: 2, column: 10 },
};

const sampleNested = {
	kind: "nested" as const,
	parent: {
		name: "outer",
		kind: "declaration" as const,
		position: { line: 1, column: 1, start: 0, end: 1 },
		isExported: false,
		parentFunction: null,
	},
	nested: {
		name: "inner",
		kind: "declaration" as const,
		position: { line: 2, column: 2, start: 0, end: 1 },
		isExported: false,
		parentFunction: "outer",
	},
	message: "Nested function should appear after all logic",
};

test("clean no-op fix results are not failures", () => {
	expect(fixResultsIndicateFailure([fixResult({ fixed: false })])).toBe(false);
});

test("successful rewrite is not a failure", () => {
	expect(
		fixResultsIndicateFailure([
			fixResult({ fixed: true, originalContent: "a", fixedContent: "b", changes: { functionsReordered: 1, statementsMoved: 0 } }),
		]),
	).toBe(false);
});

test("errors mark failure", () => {
	expect(fixResultsIndicateFailure([fixResult({ errors: ["boom"] })])).toBe(true);
});

test("exitCodeFromErrors maps known codes", () => {
	expect(exitCodeFromErrors([{ code: "CONFIG_ERROR", message: "x" }])).toBe(ExitConfig);
	expect(exitCodeFromErrors([{ code: "NO_FILES", message: "x" }])).toBe(ExitNoFiles);
	expect(exitCodeFromErrors([{ code: "USAGE", message: "x" }])).toBe(ExitUsage);
	expect(exitCodeFromErrors([{ code: "INTERNAL_ERROR", message: "x" }])).toBe(ExitInternal);
});

test("ruleDescription returns catalog text or id", () => {
	expect(ruleDescription("stepdown")).toContain("Caller-before-callee");
	expect(ruleDescription("unknown-rule")).toBe("unknown-rule");
});

test("boundedPreview empty when identical", () => {
	expect(boundedPreview("same", "same")).toBe("");
});

test("toAgentsFixResults includes content when requested", () => {
	const results = toAgentsFixResults(
		[fixResult({ fixed: true, originalContent: "old", fixedContent: "new", changes: { functionsReordered: 1, statementsMoved: 0 } })],
		{ dryRun: false, includeContent: true },
	);
	expect(results[0]?.originalContent).toBe("old");
	expect(results[0]?.fixedContent).toBe("new");
	expect(results[0]?.preview).toBeUndefined();
});

test("toAgentsFixResults dry-run preview without content", () => {
	const results = toAgentsFixResults(
		[fixResult({ fixed: true, originalContent: "old\n", fixedContent: "new\n", changes: { functionsReordered: 1, statementsMoved: 0 } })],
		{ dryRun: true, includeContent: false },
	);
	expect(results[0]?.preview).toBeDefined();
	expect(results[0]?.originalContent).toBeUndefined();
});

test("agents fix includes change breakdown and summary", () => {
	const results = toAgentsFixResults(
		[
			fixResult({
				fixed: true,
				changes: { functionsReordered: 1, statementsMoved: 2 },
			}),
		],
		{ dryRun: false, includeContent: false },
	);
	expect(results[0]?.changes).toEqual({ functionsReordered: 1, statementsMoved: 2 });
	expect(results[0]?.summary).toBe("1 function reordered, 2 statements moved");
});

test("human reporter names each change kind", async () => {
	const { stdout } = await withCapturedIo(() =>
		createHumanReporter().reportFix([
			fixResult({
				file: "x.ts",
				fixed: true,
				changes: { functionsReordered: 1, statementsMoved: 2 },
			}),
		]),
	);
	expect(stdout).toContain("Fixed: x.ts (1 function reordered, 2 statements moved)");
});

test("human reporter prints fix failures", async () => {
	const { result: code, stdout } = await withCapturedIo(() =>
		createHumanReporter().reportFix([
			fixResult({ file: "bad.ts", fixed: false, errors: ["disk full"] }),
		]),
	);
	expect(code).toBe(1);
	expect(stdout).toMatch(/Failed: bad\.ts/);
	expect(stdout).toContain("disk full");
});

test("analysis summary counts nested violations and circular dependencies", () => {
	const results = [
		analysisResult({
			file: "a.ts",
			violations: [sampleViolation],
			nestedFunctionViolations: [sampleNested],
			circularDependencies: [["a", "b", "a"]],
		}),
		analysisResult({ file: "b.ts", circularDependencies: [["c", "c"]] }),
	];
	expect(countAnalysisSummary(results)).toEqual({
		files: 2,
		violations: 2,
		circularDependencies: 2,
	});
});

test("human reporter prints a clean-file summary", async () => {
	const { result: code, stdout } = await withCapturedIo(() =>
		createHumanReporter().reportAnalyze([analysisResult()]),
	);
	expect(code).toBe(0);
	expect(stdout).toContain("1 file analyzed, no violations");
});

test("human reporter counts nested violations in the summary", async () => {
	const { result: code, stdout } = await withCapturedIo(() =>
		createHumanReporter().reportAnalyze([
			analysisResult({ nestedFunctionViolations: [sampleNested] }),
		]),
	);
	expect(code).toBe(1);
	expect(stdout).toContain("Found 1 violation in 1 files");
});

test("human reporter treats circular-only results as success", async () => {
	const { result: code, stdout } = await withCapturedIo(() =>
		createHumanReporter().reportAnalyze(
			[analysisResult({ circularDependencies: [["a", "b", "a"]] })],
			{ verbose: true },
		),
	);
	expect(code).toBe(0);
	expect(stdout).toContain("Circular dependency");
	expect(stdout).toContain("Found 1 circular dependency in 1 files");
});
