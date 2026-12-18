import { beforeAll, expect, test } from "bun:test";
import { fixFiles } from "../src/engine/fixer/files";
import { analyzeFiles } from "../src/engine/pipeline";
import { clear } from "../src/engine/registry";
import { registerDefaultRules } from "../src/engine/rules/shared/register-default-rules";
import { runCli } from "../test-support/cli-harness.test-utils";
import { analyzeCode, defaultConfig, fixCode, withTempFile } from "../test-support/verification.test-utils";

beforeAll(() => {
	clear();
	registerDefaultRules();
});

const MODULE_FIXTURE = "fixtures/test-module-scope-caller.ts";

const TDZ_CODE = `const later = () => 1;
if (import.meta.main) {
  console.log(later());
}
`;

test("analyzer: module-scope entry block reports two stepdown violations", async () => {
	const results = await analyzeFiles([MODULE_FIXTURE], defaultConfig);
	expect(results).toHaveLength(1);
	const result = results[0];
	expect(result?.violations).toHaveLength(2);
	const observed = (result?.violations ?? []).map((v) => ({
		caller: v.function.name,
		kind: v.function.kind,
		dependency: v.dependency.name,
	}));
	expect(observed).toContainEqual({ caller: "<module>", kind: "module", dependency: "config" });
	expect(observed).toContainEqual({ caller: "<module>", kind: "module", dependency: "main" });
	expect(result?.totalFunctions).toBe(2);
});

test("fixer: entry block moves above both callees and re-analysis is clean", async () => {
	const code = await Bun.file(MODULE_FIXTURE).text();
	const { result, after, fixedContent } = fixCode(code);
	expect(result.fixed).toBe(true);
	expect(result.errors).toHaveLength(0);
	const entryAt = fixedContent.indexOf("if (import.meta.main)");
	const configAt = fixedContent.indexOf("function config");
	const mainAt = fixedContent.indexOf("async function main");
	expect(entryAt).toBeGreaterThanOrEqual(0);
	expect(configAt).toBeGreaterThanOrEqual(0);
	expect(mainAt).toBeGreaterThanOrEqual(0);
	expect(entryAt).toBeLessThan(configAt);
	expect(entryAt).toBeLessThan(mainAt);
	expect(after.violations).toHaveLength(0);
});

test("fixer: module-scope call to a const arrow is refused without editing", async () => {
	const analysis = analyzeCode(TDZ_CODE);
	expect(analysis.violations).toHaveLength(1);
	expect(analysis.violations[0]?.dependency.name).toBe("later");
	await withTempFile(TDZ_CODE, async (file) => {
		const [result] = await fixFiles({ patterns: [file], config: defaultConfig });
		expect(result?.fixed).toBe(false);
		expect(result?.fixedContent).toBe(TDZ_CODE);
		expect(result?.errors.join(" ")).toContain("later");
		expect(result?.errors.join(" ")).toMatch(/line \d+/);
	});
});

test("cli: analyze reports module-scope violations and exits 1", async () => {
	const result = await runCli(["analyze", MODULE_FIXTURE, "--json"]);
	expect(result.exitCode).toBe(1);
	const data = JSON.parse(result.stdout) as {
		violations: { function: { name: string; kind: string }; dependency: { name: string } }[];
	}[];
	const observed = (data[0]?.violations ?? []).map((v) => ({
		caller: v.function.name,
		kind: v.function.kind,
		dependency: v.dependency.name,
	}));
	expect(observed).toContainEqual({ caller: "<module>", kind: "module", dependency: "config" });
	expect(observed).toContainEqual({ caller: "<module>", kind: "module", dependency: "main" });
});
