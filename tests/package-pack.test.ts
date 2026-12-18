import { statSync } from "node:fs";
import { expect, test } from "bun:test";
import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");
const maxUnpackedBytes = 500 * 1000;
const maxDistFileBytes = 200 * 1000;
const requiredPaths = [
	"src/cli.ts",
	"dist/index.js",
	"README.md",
	"CHANGELOG.md",
	"LICENSE",
	"SKILL.md",
	"stepdown-schema.json",
];

test("published tarball stays under 500 KB and does not bundle TypeScript", async () => {
	const schemaPath = resolve(repoRoot, "stepdown-schema.json");
	const schemaBefore = await Bun.file(schemaPath).text();
	const schemaMtime = statSync(schemaPath).mtimeMs;
	const built = await spawn(repoRoot, ["bun", "distribution/build.ts", "--skip-root-schema"]);
	expect(built.exitCode, built.stderr).toBe(0);
	const types = await spawn(repoRoot, ["bun", "run", "build:declaration"]);
	expect(types.exitCode, types.stderr).toBe(0);
	expect(await Bun.file(schemaPath).text()).toBe(schemaBefore);
	expect(statSync(schemaPath).mtimeMs).toBe(schemaMtime);
	const packed = await spawn(repoRoot, ["npm", "pack", "--dry-run", "--json"]);
	expect(packed.exitCode, packed.stderr).toBe(0);
	const report = parsePack(packed.stdout);
	expect(report.unpackedSize).toBeLessThan(maxUnpackedBytes);
	const paths = report.files.map((file) => file.path);
	for (const required of requiredPaths) {
		expect(paths, required).toContain(required);
	}
	expect(paths).not.toContain("dist/cli.js");
	expect(paths.some((filePath) => filePath.startsWith("dist/config/"))).toBe(false);
	const distFiles = report.files.filter((file) => file.path.startsWith("dist/"));
	expect(distFiles.length).toBeGreaterThan(0);
	for (const file of distFiles) {
		expect(file.size, file.path).toBeLessThan(maxDistFileBytes);
	}
});

async function spawn(cwd: string, argv: string[]): Promise<SpawnResult> {
	const proc = Bun.spawn(argv, { cwd, stdout: "pipe", stderr: "pipe" });
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return { exitCode, stdout, stderr };
}

function parsePack(stdout: string): PackReport {
	const start = stdout.indexOf("[");
	if (start < 0) throw new Error(`npm pack did not return JSON\n${stdout}`);
	const parsed: unknown = JSON.parse(stdout.slice(start));
	if (!Array.isArray(parsed) || !isPackReport(parsed[0])) {
		throw new Error(`npm pack JSON missing unpackedSize\n${stdout}`);
	}
	return parsed[0];
}

function isPackReport(value: unknown): value is PackReport {
	if (typeof value !== "object" || value === null) return false;
	if (!("unpackedSize" in value) || typeof value.unpackedSize !== "number") return false;
	if (!("files" in value) || !Array.isArray(value.files)) return false;
	return value.files.every(isPackFile);
}

function isPackFile(value: unknown): value is PackFile {
	if (typeof value !== "object" || value === null) return false;
	if (!("path" in value) || typeof value.path !== "string") return false;
	if (!("size" in value) || typeof value.size !== "number") return false;
	return true;
}

interface SpawnResult {
	exitCode: number;
	stdout: string;
	stderr: string;
}

interface PackReport {
	unpackedSize: number;
	files: PackFile[];
}

interface PackFile {
	path: string;
	size: number;
}
