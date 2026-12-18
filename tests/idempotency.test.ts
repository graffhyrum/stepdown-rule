import { beforeAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { analyzeFiles } from "../src/engine/pipeline";
import { fixFiles } from "../src/engine/fixer/files";
import { registerDefaultRules } from "../src/engine/rules/shared/register-default-rules";
import { clear } from "../src/engine/registry";
import {
	analyzeCode,
	cleanupTempDir,
	createTempDir,
	fixCode,
	fixConfig,
	totalViolations,
	withTempFile,
} from "../test-support/verification.test-utils";

beforeAll(() => {
	clear();
	registerDefaultRules();
});

function runFixAnalyzeLoopInMemory(code: string, maxIterations: number): void {
	let content = code;
	let prevViolations = Number.POSITIVE_INFINITY;
	for (let i = 0; i < maxIterations; i++) {
		const count = totalViolations(analyzeCode(content));
		expect(count).toBeLessThanOrEqual(prevViolations);
		prevViolations = count;
		if (count === 0) break;
		content = fixCode(content, fixConfig).fixedContent;
	}
	expect(prevViolations).toBe(0);
}

function assertIdempotent(code: string, expectsChange: boolean): void {
	const r1 = fixCode(code);
	expect(r1.result.fixed).toBe(expectsChange);
	const r2 = fixCode(r1.fixedContent);
	expect(r2.result.fixed).toBe(false);
	expect(r2.fixedContent).toBe(r1.fixedContent);
}

const idempotentCases: Array<{ name: string; code: string; expectsChange: boolean }> = [
	{
		name: "simple violations",
		code: `function helper() { return "helper"; }
function main() { return helper(); }`,
		expectsChange: true,
	},
	{
		name: "complex dependency chains",
		code: `function level3() { return "base"; }
function level2a() { level3(); }
function level2b() { level3(); }
function level1() { level2a(); level2b(); }`,
		expectsChange: true,
	},
	{
		name: "mixed function types",
		code: `const arrowHelper = () => "arrow";
function declHelper() { return "decl"; }
function main() { return arrowHelper() + declHelper(); }`,
		expectsChange: true,
	},
	{
		name: "already compliant",
		code: `function main() { return helper(); }
function helper() { return "helper"; }`,
		expectsChange: false,
	},
];

for (const { name, code, expectsChange } of idempotentCases) {
	test(`idempotent for ${name}`, () => {
		assertIdempotent(code, expectsChange);
	});
}

test("96h: fix→analyze converges", () => {
	runFixAnalyzeLoopInMemory(
		`const a = () => b();
const b = () => c();
const c = () => "leaf";`,
		5,
	);
});

test("77q: ff-elysia convergence when available", async () => {
	const ffPath = process.env.FF_ELYSIA_PATH ?? join(process.cwd(), "..", "ff-elysia");
	if (!existsSync(ffPath)) return;

	const dir = createTempDir("idempotency-temp");
	const tmpDir = join(dir, "ff-elysia-copy");
	try {
		mkdirSync(tmpDir, { recursive: true });
		cpSync(join(ffPath, "src"), join(tmpDir, "src"), { recursive: true });

		const patterns = [`${tmpDir.replaceAll("\\", "/")}/src/**/*.ts`];
		let prevViolations = Number.POSITIVE_INFINITY;

		for (let i = 0; i < 15; i++) {
			const results = await analyzeFiles(patterns, fixConfig);
			const count = results.reduce((sum, r) => sum + totalViolations(r), 0);
			expect(count).toBeLessThanOrEqual(prevViolations);
			prevViolations = count;
			if (count === 0) break;
			await fixFiles({ patterns: patterns, config: fixConfig });
		}
		expect(prevViolations).toBe(0);
	} finally {
		cleanupTempDir(dir);
	}
});

test("96h/1e0/27g: bead fixtures converge", async () => {
	const fixtures = [
		"fixtures/test-mutual-pairs.ts",
		"fixtures/test-cart-pingpong.ts",
		"fixtures/test-topo-order-sensitive.ts",
		"fixtures/test-arrow-chain.ts",
		"fixtures/test-order-repo-27g.ts",
		"fixtures/test-factory-refs.ts",
		"fixtures/test-rate-limit-pattern.ts",
		"fixtures/test-container-di.ts",
		"fixtures/test-factory-method-calls.ts",
	];

	await Promise.all(
		fixtures.map(async (fixture) => {
			const content = await Bun.file(fixture).text();
			runFixAnalyzeLoopInMemory(content, 5);
		}),
	);
});

test("integration: fixFiles disk write is idempotent", async () => {
	await withTempFile(
		`function helper() { return "helper"; }
function main() { return helper(); }`,
		async (file) => {
			const [r1] = await fixFiles({ patterns: [file], config: fixConfig });
			expect(r1?.fixed).toBe(true);
			const c1 = await Bun.file(file).text();
			const [r2] = await fixFiles({ patterns: [file], config: fixConfig });
			expect(r2?.fixed).toBe(false);
			expect(await Bun.file(file).text()).toBe(c1);
		},
	);
});
