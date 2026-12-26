import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { allowedCount, applyRenamesInMemory, buildSeedBaseline, pruneMissingKeys, serializeBaseline } from "../src/file-contract/baseline/model";
import { assertBaselineAbsent, assertBaselinePresent, readBaselineFile, writeBaselineIfChanged } from "../src/file-contract/baseline/io";
import { evaluateAgainstBaseline, exitCodeWithoutBaseline, type EvaluateOptions } from "../src/file-contract/report/evaluate";
import { comparePath, normalizeBaselineKey, UsageError } from "../src/file-contract/scan/path-key";
import { argvUsesContractFlags } from "../src/file-contract/run/contract-usage";
import { buildQualityReport, printQualityReport } from "../src/file-contract/report/quality-report";
import { pathExists, readPathLines, readRenamePairs } from "../src/file-contract/scan/read-inputs";
import {
	buildFileSelection,
	discoverFullScanKeys,
	resolveSelectionMode,
	type TargetingInputs,
} from "../src/file-contract/scan/selection";
import { BASELINE_VERSION, type BaselineDocument } from "../src/file-contract/types/baseline";
import { type QualityReportFile } from "../src/file-contract/types/report";
import { InMemoryFileService } from "../src/services/InMemoryFileService";

const originalCwd = process.cwd();
let root: string;

beforeEach(() => {
	root = mkdtempSync(path.join(os.tmpdir(), "tqa-file-contract-"));
	process.chdir(root);
});

afterEach(() => {
	process.chdir(originalCwd);
	rmSync(root, { recursive: true, force: true });
});

function writeText(relPath: string, text: string): string {
	const full = path.join(root, relPath);
	mkdirSync(path.dirname(full), { recursive: true });
	writeFileSync(full, text, "utf8");
	return full;
}

function doc(files: Record<string, number>): BaselineDocument {
	return { version: BASELINE_VERSION, files };
}

function targeting(overrides: Partial<TargetingInputs> = {}): TargetingInputs {
	return {
		filesFlags: [],
		filesFromPresent: false,
		filesFromEmpty: false,
		legacyPatternsPresent: false,
		legacyPatterns: [],
		...overrides,
	};
}

function evaluateOptions(overrides: Partial<EvaluateOptions> = {}): EvaluateOptions {
	return {
		baselineOnDisk: null,
		effectiveBaseline: null,
		reportKeys: [],
		violationCountByFile: new Map<string, number>(),
		updateBaseline: false,
		seed: false,
		fullScan: false,
		baselinePath: path.join(root, ".quality", "stepdown-rule-baseline.json"),
		...overrides,
	};
}

describe("writeBaselineIfChanged", () => {
	test("identical document leaves an existing file untouched", async () => {
		const target = writeText(
			".quality/nested/baseline.json",
			serializeBaseline(doc({ "src/b.ts": 2, "src/a.ts": 1 })),
		);
		const before = statSync(target, { bigint: true }).mtimeNs;

		await writeBaselineIfChanged(target, doc({ "src/a.ts": 1, "src/b.ts": 2 }));

		expect(statSync(target, { bigint: true }).mtimeNs).toBe(before);
		expect(await Bun.file(target).text()).toBe(
			serializeBaseline(doc({ "src/a.ts": 1, "src/b.ts": 2 })),
		);
	});

	test("changed document writes sorted pretty JSON with a trailing newline and creates parent dirs", async () => {
		const target = path.join(root, ".quality", "deep", "nested", "baseline.json");

		await writeBaselineIfChanged(target, doc({ "src/b.ts": 4, "src/zero.ts": 0, "src/a.ts": 3 }));

		expect(await Bun.file(target).text()).toBe(
			`${JSON.stringify({ version: 1, files: { "src/a.ts": 3, "src/b.ts": 4 } }, null, 2)}\n`,
		);
		expect((await pathExists(target))).toBe(true);
	});
});

describe("applyRenamesInMemory", () => {
	test("carries the count from the old key to an existing new path", async () => {
		writeText("src/new.ts", "");

		const result = await applyRenamesInMemory(doc({ "old.ts": 4 }), [
			{ from: "old.ts", to: "src/new.ts" },
		]);

		expect(result).toEqual(doc({ "src/new.ts": 4 }));
	});

	test("resolves a chain by applying the terminal rename first", async () => {
		writeText("a.ts", "");
		writeText("mid.ts", "");
		writeText("src/final.ts", "");

		const result = await applyRenamesInMemory(doc({ "mid.ts": 5 }), [
			{ from: "a.ts", to: "mid.ts" },
			{ from: "mid.ts", to: "src/final.ts" },
		]);

		expect(result).toEqual(doc({ "src/final.ts": 5 }));
	});

	test("rejects duplicate targets", async () => {
		const pairs = [
			{ from: "a.ts", to: "x.ts" },
			{ from: "b.ts", to: "x.ts" },
		];
		await expect(applyRenamesInMemory(doc({}), pairs)).rejects.toThrow(UsageError);
		await expect(applyRenamesInMemory(doc({}), pairs)).rejects.toThrow(
			"rename map: duplicate to path",
		);
	});

	test("rejects cycles", async () => {
		const pairs = [
			{ from: "a.ts", to: "b.ts" },
			{ from: "b.ts", to: "a.ts" },
		];
		await expect(applyRenamesInMemory(doc({}), pairs)).rejects.toThrow(UsageError);
		await expect(applyRenamesInMemory(doc({}), pairs)).rejects.toThrow(
			"rename map contains a cycle",
		);
	});

	test("rejects a target that already has a baseline key", async () => {
		writeText("dest.ts", "");
		await expect(
			applyRenamesInMemory(doc({ "a.ts": 1, "dest.ts": 2 }), [
				{ from: "a.ts", to: "dest.ts" },
			]),
		).rejects.toThrow("rename map: to path already has a baseline key: dest.ts");
	});

	test("rejects a target that does not exist and ignores absent source keys", async () => {
		await expect(
			applyRenamesInMemory(doc({ "a.ts": 1 }), [{ from: "a.ts", to: "ghost.ts" }]),
		).rejects.toThrow("rename map: to path does not exist: ghost.ts");

		writeText("exists.ts", "");
		expect(
			await applyRenamesInMemory(doc({ "a.ts": 1 }), [{ from: "missing.ts", to: "exists.ts" }]),
		).toEqual(doc({ "a.ts": 1 }));
	});
});

describe("readBaselineFile", () => {
	test("reads a valid file and drops non-positive counts", async () => {
		const target = writeText(
			"baseline.json",
			`${JSON.stringify({ version: 1, files: { "a.ts": 3, "b.ts": 0 } })}\n`,
		);
		expect(await readBaselineFile(target)).toEqual(doc({ "a.ts": 3 }));
	});

	test("returns null for a missing file", async () => {
		expect(await readBaselineFile(path.join(root, "missing.json"))).toBeNull();
	});

	const invalidCases: Array<[string, string, string]> = [
		// Bun.file().text() strips one leading BOM, so a second one is needed to reach the guard.
		["bom", `\uFEFF\uFEFF{"version":1,"files":{}}`, "baseline file: UTF-8 BOM is not allowed"],
		["invalid-json", "{ broken", "baseline file: invalid JSON"],
		["invalid-shape", "null", "baseline file: invalid shape"],
		["wrong-version", `{"version":2,"files":{}}`, "baseline file: unsupported version"],
		["files-array", `{"version":1,"files":[]}`, "baseline file: invalid files map"],
		["files-number", `{"version":1,"files":5}`, "baseline file: invalid files map"],
		["bad-key", `{"version":1,"files":{"../x.ts":2}}`, "baseline file: invalid key ../x.ts"],
		["negative-count", `{"version":1,"files":{"a.ts":-1}}`, "baseline file: invalid count for a.ts"],
		["string-count", `{"version":1,"files":{"a.ts":"2"}}`, "baseline file: invalid count for a.ts"],
	];

	for (const [label, raw, message] of invalidCases) {
		test(`rejects ${label}`, async () => {
			const target = writeText(`invalid-${label}.json`, raw);
			await expect(readBaselineFile(target)).rejects.toThrow(UsageError);
			await expect(readBaselineFile(target)).rejects.toThrow(message);
		});
	}
});

describe("baseline document helpers", () => {
	test("serializeBaseline sorts keys, pretty-prints, and omits non-positive counts", () => {
		expect(serializeBaseline(doc({ "b.ts": 2, "a.ts": 1, "zero.ts": 0 }))).toBe(
			`${JSON.stringify({ version: 1, files: { "a.ts": 1, "b.ts": 2 } }, null, 2)}\n`,
		);
	});

	test("allowedCount uses the baseline count or zero", () => {
		expect(allowedCount(doc({ "a.ts": 2 }), "a.ts")).toBe(2);
		expect(allowedCount(doc({ "a.ts": 2 }), "missing.ts")).toBe(0);
		expect(allowedCount(null, "a.ts")).toBe(0);
	});

	test("buildSeedBaseline keeps only positive counts and sets the version", () => {
		const violations = new Map<string, number>([
			["a.ts", 3],
			["b.ts", 0],
			["c.ts", -2],
		]);
		expect(buildSeedBaseline(violations)).toEqual(doc({ "a.ts": 3 }));
	});

	test("pruneMissingKeys drops absent keys and preserves the rest", () => {
		const pruned = pruneMissingKeys(
			doc({ "a.ts": 1, "b.ts": 2, "c.ts": 3 }),
			new Set(["a.ts", "c.ts"]),
		);
		expect(pruned).toEqual(doc({ "a.ts": 1, "c.ts": 3 }));
	});

	test("assertBaselineAbsent throws only when a baseline file exists", async () => {
		const target = path.join(root, "baseline.json");
		await expect(assertBaselineAbsent(target)).resolves.toBeUndefined();
		writeText("baseline.json", "{}");
		await expect(assertBaselineAbsent(target)).rejects.toThrow(UsageError);
		await expect(assertBaselineAbsent(target)).rejects.toThrow("baseline file already exists");
	});

	test("assertBaselinePresent throws only when the baseline is null and suggests --seed", () => {
		expect(() => assertBaselinePresent(null)).toThrow(UsageError);
		expect(() => assertBaselinePresent(null)).toThrow(
			"baseline file missing; run a full scan with --seed first",
		);
		expect(() => assertBaselinePresent(doc({ "a.ts": 1 }))).not.toThrow();
	});
});

describe("readPathLines", () => {
	test("reads lines, skips blanks, strips trailing CR, and normalizes keys", async () => {
		const target = writeText("paths.txt", "src/a.ts\r\n\r\n.\\src\\b.ts\n");
		expect(await readPathLines(target, "--files-from")).toEqual(["src/a.ts", "src/b.ts"]);
	});

	test("rejects a BOM", async () => {
		const target = writeText("bom.txt", "\uFEFF\uFEFFsrc/a.ts\n");
		await expect(readPathLines(target, "--files-from")).rejects.toThrow(UsageError);
		await expect(readPathLines(target, "--files-from")).rejects.toThrow(
			"--files-from: UTF-8 BOM is not allowed",
		);
	});

	test("rejects NUL bytes", async () => {
		const target = writeText("nul.txt", "src/a.ts\0\n");
		await expect(readPathLines(target, "--files-from")).rejects.toThrow(UsageError);
		await expect(readPathLines(target, "--files-from")).rejects.toThrow(
			"--files-from: contains NUL",
		);
	});
});

describe("readRenamePairs", () => {
	test("parses tab-separated pairs with CR stripping and key normalization", async () => {
		const target = writeText(
			"renames.txt",
			"old.ts\tsrc/new.ts\r\n.\\other.ts\tsrc/other.ts\n\r\n",
		);
		expect(await readRenamePairs(target, "--renames-from")).toEqual([
			{ from: "old.ts", to: "src/new.ts" },
			{ from: "other.ts", to: "src/other.ts" },
		]);
	});

	test("rejects a BOM", async () => {
		const target = writeText("bom.txt", "\uFEFF\uFEFFa.ts\tb.ts\n");
		await expect(readRenamePairs(target, "--renames-from")).rejects.toThrow(UsageError);
		await expect(readRenamePairs(target, "--renames-from")).rejects.toThrow(
			"--renames-from: UTF-8 BOM is not allowed",
		);
	});

	test("rejects lines without exactly one tab", async () => {
		const zero = writeText("zero-tabs.txt", "a.ts b.ts\n");
		const two = writeText("two-tabs.txt", "a.ts\tb.ts\tc.ts\n");
		await expect(readRenamePairs(zero, "--renames-from")).rejects.toThrow(
			"--renames-from: expected from<TAB>to on each line",
		);
		await expect(readRenamePairs(two, "--renames-from")).rejects.toThrow(
			"--renames-from: expected from<TAB>to on each line",
		);
	});
});

describe("pathExists", () => {
	test("reports an unreadable source as an input error", async () => {
		const dir = path.join(root, "a-directory");
		mkdirSync(dir);
		await expect(readPathLines(dir, "--files-from")).rejects.toThrow(
			"--files-from: cannot read",
		);
		await expect(readRenamePairs(dir, "--renames-from")).rejects.toThrow(
			"--renames-from: cannot read",
		);
	});

	test("reports real files and missing paths", async () => {
		const target = writeText("exists.ts", "");
		expect(await pathExists(target)).toBe(true);
		expect(await pathExists(path.join(root, "missing.ts"))).toBe(false);
	});
});

describe("selection", () => {
	test("buildFileSelection uses full-mode defaults without targeting", async () => {
		const selection = await buildFileSelection(targeting(), [], new InMemoryFileService());
		expect(selection).toEqual({
			mode: "full",
			patterns: ["src/**/*.ts"],
			scopedKeys: [],
			legacyPatternsPresent: false,
			legacyExpandedEmpty: false,
		});
	});

	test("buildFileSelection merges literals and expanded legacy globs, filtering invalid keys", async () => {
		for (const rel of ["src/a.ts", "src/b.ts"]) writeText(rel, "");
		const service = new InMemoryFileService({
			"src/a.ts": "",
			"src/b.ts": "",
			"src/c.tsx": "",
			"README.md": "",
			"src/stepdown-rule.ts": "",
		});

		const selection = await buildFileSelection(
			targeting({
				filesFlags: ["src/a.ts"],
				legacyPatternsPresent: true,
				legacyPatterns: ["src/*.ts"],
			}),
			["src/a.ts", "README.md", "src/missing.ts", "./src/b.ts"],
			service,
		);

		expect(selection.mode).toBe("scoped");
		expect(selection.patterns).toEqual(["src/*.ts"]);
		expect(selection.scopedKeys).toEqual(["src/a.ts", "src/b.ts"]);
		expect(selection.legacyPatternsPresent).toBe(true);
		expect(selection.legacyExpandedEmpty).toBe(false);
	});

	test("buildFileSelection flags an empty legacy expansion only without literals", async () => {
		const service = new InMemoryFileService({ "src/a.ts": "" });
		const inputs = targeting({
			filesFromPresent: true,
			legacyPatternsPresent: true,
			legacyPatterns: ["nope/*.ts"],
		});

		expect(await buildFileSelection(inputs, [], service)).toEqual({
			mode: "scoped",
			patterns: ["nope/*.ts"],
			scopedKeys: [],
			legacyPatternsPresent: true,
			legacyExpandedEmpty: true,
		});

		const withLiteral = await buildFileSelection(
			{ ...inputs, filesFlags: ["src/a.ts"] },
			["src/a.ts"],
			service,
		);
		expect(withLiteral.legacyExpandedEmpty).toBe(false);
		expect(withLiteral.scopedKeys).toEqual([]);
	});

	test("buildFileSelection keeps the default pattern when scoped without legacy patterns", async () => {
		writeText("src/a.ts", "");
		const selection = await buildFileSelection(
			targeting({ filesFlags: ["src/a.ts"] }),
			["src/a.ts"],
			new InMemoryFileService(),
		);
		expect(selection.patterns).toEqual(["src/**/*.ts"]);
		expect(selection.scopedKeys).toEqual(["src/a.ts"]);
		expect(selection.legacyPatternsPresent).toBe(false);
	});

	test("resolveSelectionMode distinguishes full and scoped targeting", () => {
		expect(resolveSelectionMode(targeting())).toBe("full");
		expect(resolveSelectionMode(targeting({ filesFromPresent: true, filesFromEmpty: true }))).toBe(
			"full",
		);
		expect(resolveSelectionMode(targeting({ filesFlags: ["src/a.ts"] }))).toBe("scoped");
		expect(resolveSelectionMode(targeting({ legacyPatternsPresent: true }))).toBe("scoped");
		expect(resolveSelectionMode(targeting({ filesFromPresent: true, filesFromEmpty: false }))).toBe(
			"scoped",
		);
	});

	test("discoverFullScanKeys maps resolved files to normalized POSIX keys", async () => {
		const absolute = path.join(root, "src", "abs.ts");
		const service = new InMemoryFileService({
			"src/a.ts": "",
			"src\\sub\\b.ts": "",
			[absolute]: "",
		});

		const keys = await discoverFullScanKeys(["src/**/*.ts", absolute], service);
		expect([...keys].sort()).toEqual(["src/a.ts", "src/sub/b.ts", "src/abs.ts"].sort());
		expect(await discoverFullScanKeys([], service)).toEqual([]);
	});
});

describe("comparePath", () => {
	test("orders strings by UTF-16 code unit", () => {
		expect(comparePath("src/B.ts", "src/_x.ts")).toBe(-1);
		expect(comparePath("src/_x.ts", "src/a.ts")).toBe(-1);
		expect(comparePath("src/a.ts", "src/a.ts")).toBe(0);
		expect(comparePath("src/a.ts", "src/B.ts")).toBe(1);
	});
});

describe("argvUsesContractFlags", () => {
	test("detects contract flags in bare and equals form", () => {
		expect(argvUsesContractFlags(["analyze", "--files", "src/a.ts"])).toBe(true);
		expect(argvUsesContractFlags(["analyze", "--report=json"])).toBe(true);
		expect(argvUsesContractFlags(["doctor", "--seed"])).toBe(true);
		expect(argvUsesContractFlags(["analyze", "src/**/*.ts", "--json"])).toBe(false);
	});
});

describe("normalizeBaselineKey", () => {
	test("strips CR, converts backslashes, removes ./, and resolves absolute paths in cwd", () => {
		expect(normalizeBaselineKey("src/a.ts\r")).toBe("src/a.ts");
		expect(normalizeBaselineKey("src\\sub\\b.ts")).toBe("src/sub/b.ts");
		expect(normalizeBaselineKey("./src/a.ts")).toBe("src/a.ts");
		expect(normalizeBaselineKey(path.join(root, "src", "x.ts"))).toBe("src/x.ts");
	});

	const invalidPaths: Array<[string, string, string]> = [
		["newline", "src/\na.ts", "path contains invalid characters"],
		["nul", "src/\0a.ts", "path contains invalid characters"],
		["outside cwd", "/tmp/some-other-directory/x.ts", "path escapes cwd"],
		["empty", "", "invalid path"],
		["dot", ".", "invalid path"],
		["dotdot", "..", "invalid path"],
	];

	for (const [label, raw, message] of invalidPaths) {
		test(`rejects ${label}`, () => {
			expect(() => normalizeBaselineKey(raw)).toThrow(UsageError);
			expect(() => normalizeBaselineKey(raw)).toThrow(message);
		});
	}
});

describe("evaluateAgainstBaseline", () => {
	test("seed returns a seed document and leaves the baseline file unwritten", async () => {
		const result = await evaluateAgainstBaseline(
			evaluateOptions({
				reportKeys: ["src/a.ts", "src/b.ts"],
				violationCountByFile: new Map([
					["src/a.ts", 3],
					["src/b.ts", 0],
				]),
				seed: true,
			}),
		);

		expect(result.exitCode).toBe(0);
		expect(result.report.totals).toEqual({ files: 2, violations: 3, failed: 1 });
		// The report is built from the pre-seed rows, so it still records the failing row.
		expect(result.report.exitCode).toBe(1);
		expect(result.report.ok).toBe(false);
		expect(result.seedBaseline).toEqual(doc({ "src/a.ts": 3 }));
		expect(await pathExists(path.join(root, ".quality", "stepdown-rule-baseline.json"))).toBe(false);
	});

	test("updateBaseline shrinks reported counts and keeps unselected keys", async () => {
		const target = writeText(
			".quality/stepdown-rule-baseline.json",
			JSON.stringify(doc({ "src/a.ts": 5, "src/b.ts": 4, "src/c.ts": 2 })),
		);
		const baseline = await readBaselineFile(target);

		const result = await evaluateAgainstBaseline(
			evaluateOptions({
				baselineOnDisk: baseline,
				effectiveBaseline: baseline,
				reportKeys: ["src/a.ts", "src/b.ts"],
				violationCountByFile: new Map([["src/a.ts", 2]]),
				baselinePath: target,
				updateBaseline: true,
			}),
		);

		expect(result.exitCode).toBe(0);
		expect(result.seedBaseline).toBeUndefined();
		expect(await readBaselineFile(target)).toEqual(doc({ "src/a.ts": 2, "src/c.ts": 2 }));
	});

	test("fullScan update prunes keys outside the report", async () => {
		const target = writeText(
			".quality/stepdown-rule-baseline.json",
			JSON.stringify(doc({ "src/a.ts": 5, "src/b.ts": 4, "src/c.ts": 2 })),
		);
		const baseline = await readBaselineFile(target);

		const result = await evaluateAgainstBaseline(
			evaluateOptions({
				baselineOnDisk: baseline,
				effectiveBaseline: baseline,
				reportKeys: ["src/a.ts"],
				violationCountByFile: new Map([["src/a.ts", 2]]),
				baselinePath: target,
				updateBaseline: true,
				fullScan: true,
			}),
		);

		expect(result.exitCode).toBe(0);
		expect(await readBaselineFile(target)).toEqual(doc({ "src/a.ts": 2 }));
	});

	test("updateBaseline does not write when a reported file exceeds its baseline", async () => {
		const target = path.join(root, ".quality", "stepdown-rule-baseline.json");
		const baseline = doc({ "src/a.ts": 1 });

		const result = await evaluateAgainstBaseline(
			evaluateOptions({
				baselineOnDisk: baseline,
				effectiveBaseline: baseline,
				reportKeys: ["src/a.ts"],
				violationCountByFile: new Map([["src/a.ts", 3]]),
				baselinePath: target,
				updateBaseline: true,
			}),
		);

		expect(result.exitCode).toBe(1);
		expect(result.report.files[0]?.status).toBe("fail");
		expect(await pathExists(target)).toBe(false);
	});

	test("without a baseline the report reflects raw violations", async () => {
		const result = await evaluateAgainstBaseline(
			evaluateOptions({
				reportKeys: ["src/a.ts", "src/b.ts"],
				violationCountByFile: new Map([["src/a.ts", 2]]),
			}),
		);
		expect(result.exitCode).toBe(1);
		expect(result.report.totals).toEqual({ files: 2, violations: 2, failed: 1 });
		expect(result.report.files[1]?.baseline).toBe(0);
	});

	test("exitCodeWithoutBaseline inspects the reported keys", () => {
		expect(
			exitCodeWithoutBaseline(new Map([["src/a.ts", 1]]), ["src/a.ts", "src/b.ts"]),
		).toBe(1);
		expect(exitCodeWithoutBaseline(new Map([["ignored.ts", 9]]), ["src/a.ts"])).toBe(0);
	});
});

describe("printQualityReport", () => {
	test("writes exactly one JSON line to the console", () => {
		const rows: QualityReportFile[] = [
			{ path: "src/b.ts", violations: 0, baseline: 0, status: "ok" },
			{ path: "src/a.ts", violations: 2, baseline: 1, status: "fail" },
		];
		const report = buildQualityReport(rows, 1);
		const logSpy = spyOn(console, "log").mockImplementation(() => {});
		try {
			printQualityReport(report);
			expect(logSpy).toHaveBeenCalledTimes(1);
			expect(logSpy.mock.calls[0]?.[0]).toBe(JSON.stringify(report));
			expect(logSpy.mock.calls[0]?.[0]).not.toContain("\n");
		} finally {
			logSpy.mockRestore();
		}
	});
});
