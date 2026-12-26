import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const binary = join(root, "blood-port", "ps");
const bun = process.execPath;

const scratch = mkdtempSync(join(root, "tests", "uj1-fix-"));
const rel = scratch.slice(root.length + 1);

const cases = [];

for (const name of sorted(readdirSync(join(root, "fixtures")).filter((f) => f.endsWith(".ts")))) {
	cases.push({
		name: `fixture:${name}`,
		files: { "case.ts": readFileSync(join(root, "fixtures", name), "utf8") }
	});
}

cases.push({
	name: "safe-clean-tree",
	files: {
		"entry.ts":
			[
				"// Clean module: callers above callees, logic before nested helpers",
				"export function main(input: string) {",
				"    const normalized = normalize(input);",
				"    return format(normalized);",
				"}",
				"function format(value: string) {",
				"    return value.toUpperCase();",
				"}",
				"function normalize(value: string) {",
				"    return value.trim();",
				"}"
			].join("\n") + "\n",
		"helper.ts": "export const identity = (x: number) => x;\n"
	}
});

cases.push({
	name: "tdz-unsafe-refusal",
	files: {
		"case.ts": "const helper = () => 1;\nconst caller = () => helper();\ncaller();\n"
	}
});

let passed = 0;

try {
	for (const testCase of cases) {
		check(testCase);

		passed++;
	}

	console.log(`\nALL FIX PARITY CHECKS PASSED (${passed} cases)`);
} finally {
	rmSync(scratch, { recursive: true, force: true });
}

function check(testCase) {
	const slug = testCase.name.replace(/[^a-zA-Z0-9_-]/g, "_");
	const dir = join(scratch, slug);

	mkdirSync(dir, { recursive: true });

	const caseRel = `${rel}/${slug}`;

	const writeInputs = () => {
		for (const [file, content] of Object.entries(testCase.files)) {
			writeFileSync(join(dir, file), content);
		}
	};

	const readFiles = () => {
		const out = {};

		for (const file of Object.keys(testCase.files)) {
			out[file] = readFileSync(join(dir, file), "utf8");
		}

		return out;
	};

	const tsDry = (format) => run(bun, ["src/cli.ts", "fix", "--dry-run", ...format, caseRel], root);
	const bloodDry = (format) => run(binary, ["fix", "--dry-run", ...format, caseRel], root);
	const tsFix = (format) => run(bun, ["src/cli.ts", "fix", ...format, caseRel], root);
	const bloodFix = (format) => run(binary, ["fix", ...format, caseRel], root);

	const expect = (cond, label, extra = "") => {
		if (!cond) {
			throw new Error(`${testCase.name}: ${label}${extra ? `\n${extra}` : ""}`);
		}
	};

	writeInputs();

	const inputBytes = readFiles();
	const a = tsDry(["--json"]);
	const b = bloodDry(["--json"]);

	expect(
		a.status === b.status,
		"dry-run --json exit code",
		`${a.status} vs ${b.status}\n${a.stderr}\n${b.stderr}`
	);

	expect(a.stdout === b.stdout, "dry-run --json stdout", diffPreview(a.stdout, b.stdout));

	expect(JSON.stringify(readFiles()) === JSON.stringify(inputBytes), "dry-run wrote files");

	const json = JSON.parse(a.stdout);

	const summary = json
		.map(
			(r) =>
				`${r.fixed ? "fixed" : "unchanged"}:${r.changes.functionsReordered}f/${r.changes.statementsMoved}s/${r.errors.length}e`
		)
		.join(" ");

	const ah = tsDry([]);
	const bh = bloodDry([]);

	expect(ah.status === bh.status, "dry-run human exit code", `${ah.status} vs ${bh.status}`);

	expect(ah.stdout === bh.stdout, "dry-run human stdout", diffPreview(ah.stdout, bh.stdout));

	expect(JSON.stringify(readFiles()) === JSON.stringify(inputBytes), "dry-run human wrote files");

	const aa = tsDry(["--format", "agents"]);
	const ba = bloodDry(["--format", "agents"]);

	expect(aa.status === ba.status, "dry-run agents exit code", `${aa.status} vs ${ba.status}`);

	expect(aa.stdout === ba.stdout, "dry-run agents stdout", diffPreview(aa.stdout, ba.stdout));

	writeInputs();

	const ta = tsFix(["--json"]);
	const tsBytes = readFiles();

	writeInputs();

	const bb = bloodFix(["--json"]);
	const bloodBytes = readFiles();

	expect(
		ta.status === bb.status,
		"fix --json exit code",
		`${ta.status} vs ${bb.status}\n${ta.stderr}\n${bb.stderr}`
	);

	expect(ta.stdout === bb.stdout, "fix --json stdout", diffPreview(ta.stdout, bb.stdout));

	expect(
		JSON.stringify(tsBytes) === JSON.stringify(bloodBytes),
		"fixed file bytes",
		diffPreview(JSON.stringify(tsBytes, null, 2), JSON.stringify(bloodBytes, null, 2))
	);

	const ta2 = tsFix(["--json"]);
	const bb2 = bloodFix(["--json"]);

	expect(ta2.status === bb2.status, "second fix exit code", `${ta2.status} vs ${bb2.status}`);

	expect(ta2.stdout === bb2.stdout, "second fix stdout", diffPreview(ta2.stdout, bb2.stdout));

	expect(JSON.stringify(readFiles()) === JSON.stringify(tsBytes), "second fix changed bytes");

	console.log(`${testCase.name.padEnd(44)} exit=${ta.status} ${summary}`);
}

function diffPreview(a, b) {
	const la = a.split("\n");
	const lb = b.split("\n");
	const lines = [];

	for (let i = 0; i < Math.max(la.length, lb.length) && lines.length < 24; i++) {
		if (la[i] !== lb[i]) {
			if (la[i] !== undefined) lines.push(`- ts: ${la[i].slice(0, 240)}`);

			if (lb[i] !== undefined) lines.push(`+ bl: ${lb[i].slice(0, 240)}`);
		}
	}

	return lines.join("\n");
}

function run(cmd, args, cwd) {
	const res = spawnSync(cmd, args, {
		cwd,
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
		env: { ...process.env, NO_COLOR: "1" }
	});

	if (res.error) throw res.error;

	return res;
}

function sorted(list) {
	return [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
