import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");

const importCheck = [
	'import * as stepdown from "@graffhyrum/stepdown-rule";',
	'if (typeof stepdown.analyzeFiles !== "function") process.exit(1);',
	"",
].join("\n");

if (import.meta.main) {
	process.exit(await main());
}

async function main(): Promise<number> {
	const version = await capture(repoRoot, ["node", "-v"]);

	if (version.code !== 0) return fail(version.stderr);

	if (!version.stdout.startsWith("v26.")) {
		return fail(`pack-smoke: expected Node 26, found ${version.stdout.trim()}\n`);
	}

	const dir = await mkdtemp(join(tmpdir(), "stepdown-pack-"));

	let tarball = "";

	try {
		if ((await run(repoRoot, ["bun", "run", "build"])) !== 0) return 1;

		const packed = await capture(repoRoot, ["npm", "pack", "--json"]);

		if (packed.code !== 0) return fail(packed.stderr);

		tarball = join(repoRoot, filenameFromPack(packed.stdout));

		await Bun.write(
			join(dir, "package.json"),
			`${JSON.stringify({ name: "stepdown-pack-smoke", private: true })}\n`,
		);

		const installed = await run(dir, ["npm", "install", "--no-audit", "--no-fund", tarball]);

		if (installed !== 0) return installed;

		const bin = join(dir, "node_modules", ".bin", "stepdown-rule");

		if ((await run(dir, [bin, "--help"])) !== 0) return 1;

		const checker = join(dir, "import-check.mjs");

		await Bun.write(checker, importCheck);

		if ((await run(dir, ["node", checker])) !== 0) return 1;

		if ((await run(dir, ["bun", checker])) !== 0) return 1;

		return 0;
	} finally {
		await rm(dir, { recursive: true, force: true });

		if (tarball !== "") await rm(tarball, { force: true });
	}
}

function fail(message: string): number {
	process.stderr.write(message);

	return 1;
}

async function run(cwd: string, argv: string[]): Promise<number> {
	const proc = Bun.spawn(argv, { cwd, stdout: "inherit", stderr: "inherit" });

	return proc.exited;
}

async function capture(cwd: string, argv: string[]): Promise<Captured> {
	const proc = Bun.spawn(argv, { cwd, stdout: "pipe", stderr: "pipe" });

	const [stdout, stderr, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);

	return { code, stdout, stderr };
}

function filenameFromPack(stdout: string): string {
	const start = stdout.indexOf("[");

	if (start < 0) throw new Error(`npm pack did not return JSON\n${stdout}`);

	const parsed: unknown = JSON.parse(stdout.slice(start));

	if (!Array.isArray(parsed) || !isPackDoc(parsed[0])) {
		throw new Error(`npm pack JSON missing filename\n${stdout}`);
	}

	return parsed[0].filename;
}

function isPackDoc(value: unknown): value is { filename: string } {
	if (typeof value !== "object" || value === null) return false;

	return "filename" in value && typeof value.filename === "string";
}

interface Captured {
	code: number;
	stdout: string;
	stderr: string;
}
