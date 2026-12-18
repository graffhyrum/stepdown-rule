import { beforeAll, expect, test } from "bun:test";
import { analyzeFiles } from "../src/engine/pipeline";
import { registerDefaultRules } from "../src/engine/rules/shared/register-default-rules";
import { clear } from "../src/engine/registry";
import { analyzeCode, defaultConfig } from "../test-support/verification.test-utils";

beforeAll(() => {
	clear();
	registerDefaultRules();
});

// --- Core behavior ---

test("detects stepdown violations", async () => {
	const results = await analyzeFiles(["fixtures/test-violations.ts"], defaultConfig);

	expect(results).toHaveLength(1);
	const [result] = results;
	expect(result).toBeDefined();
	expect(result?.violations).toHaveLength(4);

	const pairs = (result?.violations ?? []).map((v) => ({
		caller: v.function.name,
		dependency: v.dependency.name,
	}));
	expect(pairs).toContainEqual({ caller: "_main", dependency: "createUser" });
	expect(pairs).toContainEqual({ caller: "_main", dependency: "validateEmail" });
	expect(pairs).toContainEqual({ caller: "createUser", dependency: "hashPassword" });
	expect(pairs).toContainEqual({ caller: "_processData", dependency: "cleanData" });
});

test("reports no violations when code is properly ordered", async () => {
	const results = await analyzeFiles(["fixtures/test-correct.ts"], defaultConfig);

	expect(results).toHaveLength(1);
	expect(results[0]?.violations).toHaveLength(0);
});

test("detects circular dependencies", async () => {
	const results = await analyzeFiles(["fixtures/test-circular.ts"], defaultConfig);

	expect(results).toHaveLength(1);
	expect(results[0]?.circularDependencies.length).toBeGreaterThan(0);
});

// --- Edge cases: variable declarations ---

test("does not count destructured function bindings as top-level functions", () => {
	const result = analyzeCode(`const { prop } = { prop: () => "test" };`);
	expect(result.totalFunctions).toBe(0);
});

test("uninitialized function-typed binding is not counted as a function", () => {
	const result = analyzeCode(`let myFunc: () => void;\nmyFunc = () => console.log("test");`);
	expect(result.totalFunctions).toBe(0);
});

test("array-destructured arrows are not counted as top-level functions", () => {
	const result = analyzeCode(`const [first, second] = [() => "a", () => "b"];`);
	expect(result.totalFunctions).toBe(0);
});

test("counts only functions in mixed variable declarations", () => {
	const result = analyzeCode(
		`const notAFunction = 42;
const thisIsAFunction = () => "function";
function main() { return thisIsAFunction(); }`,
	);
	expect(result.totalFunctions).toBe(2);
});

test("counts exported and non-exported functions consistently", () => {
	const result = analyzeCode(
		`export const exportedFunc = () => "exported";
const nonExportedFunc = () => "not exported";
export function exportedDecl() { return "decl"; }
function nonExportedDecl() { return "not exported"; }`,
	);
	expect(result.totalFunctions).toBe(4);
});

// --- Edge cases: call graph ---

test("handles arrow functions in call graph", () => {
	const result = analyzeCode(
		`const arrowA = () => arrowB();
const arrowB = () => "B";
function main() { return arrowA(); }`,
	);
	expect(result.violations.length).toBeGreaterThan(0);
});

test("detects stepdown when function expression is called before definition", () => {
	const result = analyzeCode(
		`const funcExpr = function() { return helper(); };
function helper() { return "helper"; }
function main() { return funcExpr(); }`,
	);
	expect(result.totalFunctions).toBe(3);
	const pairs = result.violations.map((v) => ({
		caller: v.function.name,
		dependency: v.dependency.name,
	}));
	expect(pairs.length).toBeGreaterThan(0);
	expect(pairs).toContainEqual({ caller: "main", dependency: "funcExpr" });
});

test("handles shared dependency (multiple callers)", () => {
	const result = analyzeCode(
		`function d() { return 42; }
function c() { return d(); }
function b() { return d(); }
function a() { return b() + c(); }`,
	);
	expect(result.totalFunctions).toBe(4);
	expect(result.violations.length).toBeGreaterThan(0);
});

test("handles standalone functions with no dependencies", () => {
	const result = analyzeCode(
		`function a() { return 1; }
function b() { return 2; }
function c() { return 3; }`,
	);
	expect(result.totalFunctions).toBe(3);
	expect(result.violations).toHaveLength(0);
});

// --- Edge cases: empty / malformed ---

test("handles empty files", () => {
	const result = analyzeCode("");
	expect(result.totalFunctions).toBe(0);
	expect(result.violations).toHaveLength(0);
});

test("handles files with only comments", () => {
	const result = analyzeCode("// comment\n/* block */");
	expect(result.totalFunctions).toBe(0);
});

test("same-named functions in different arrow callback scopes don't produce cross-scope violations", () => {
	const result = analyzeCode(`const run = (name: string, fn: () => void) => fn();
run("suite1", () => {
  function helper() { return 1; }
  function main() { return helper(); }
});
run("suite2", () => {
  function helper() { return 2; }
  function main() { return helper(); }
});`);
	// Functions inside callbacks should have a parent scope — not appear as top-level.
	// The two module-level run(...) calls are violations; no nested function leaks across scopes.
	expect(result.violations).toHaveLength(2);
	expect(result.violations.every((v) => v.function.name === "<module>")).toBe(true);
	expect(result.violations.map((v) => v.dependency.name).sort()).toEqual(["run", "run"]);
});

test("arrow parent with referenced nested function has no false-positive nested violation", () => {
	const result = analyzeCode(`const parent = () => {
  const x = helper();
  return x;
  function helper() { return 42; }
};`);
	expect(result.nestedFunctionViolations).toHaveLength(0);
});
