import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

const binary = join(root, "blood-port", "ps");

const bun = process.execPath;

const gateDirs = [
	"src",
	"quality-gate",
	"git-hooks",
	"mutation-testing",
	"distribution",
	"tests",
	"test-support"
];

const scratch = mkdtempSync(join(tmpdir(), "stepdown-blood-parity-"));

try {
	for (const corpus of corpora()) {
		check(corpus, scratch);
	}

	checkFailClosed(scratch);

	console.log("ALL PARITY CHECKS PASSED");
} finally {
	rmSync(scratch, { recursive: true, force: true });
}

function checkFailClosed(scratch) {
	const bad = "bad-parse.ts";

	writeFileSync(join(scratch, bad), "export function f( {\n");

	const res = spawnSync(binary, [join(scratch, bad)], {
		cwd: scratch,
		encoding: "utf8",
		env: { ...process.env, PWD: scratch }
	});

	const ok = res.status === 1 && res.stdout.includes(":0:parse_error:");

	console.log(
		`fail-closed: exit=${res.status} parse_error=${res.stdout.includes(":0:parse_error:")}`
	);

	if (!ok) {
		throw new Error(`fail-closed check failed: ${res.stdout}${res.stderr}`);
	}
}

function check(corpus, scratch) {
	const rel = corpus.files.map((f) => f.slice(root.length + 1));

	const listPath = join(scratch, `${corpus.name}.txt`);

	writeFileSync(listPath, rel.join("\n") + "\n");

	const baseline = run(
		bun,
		["src/cli.ts", "analyze", "--format", "json", "--files-from", listPath],
		root
	);

	if (baseline.status !== 0 && baseline.status !== 1) {
		throw new Error(`${corpus.name}: baseline failed (${baseline.status}): ${baseline.stderr}`);
	}

	const expected = new Set();

	const results = JSON.parse(baseline.stdout);

	for (const file of results) {
		for (const v of file.violations) {
			expected.add(`${v.file}:${v.callSite.line}:stepdown`);
		}

		for (const n of file.nestedFunctionViolations) {
			expected.add(`${n.file}:${n.nested.position.line}:nested`);
		}
	}

	const blood = run(binary, rel, root);

	if (blood.status !== 0) {
		throw new Error(`${corpus.name}: blood exited ${blood.status}: ${blood.stderr}`);
	}

	const lines = blood.stdout.split("\n").filter(Boolean);

	const got = new Set(lines);

	const parseErrors = lines.filter((l) => l.includes(":0:parse_error:"));

	const missing = [...expected].filter((x) => !got.has(x));

	const extra = [...got].filter((x) => !expected.has(x));

	console.log(
		`${corpus.name}: files=${rel.length} expected=${expected.size} got=${got.size} ` +
			`missing=${missing.length} extra=${extra.length} parse_errors=${parseErrors.length}`
	);

	if (missing.length) {
		console.log("MISSING:\n" + missing.join("\n"));
	}

	if (extra.length) {
		console.log("EXTRA:\n" + extra.join("\n"));
	}

	if (parseErrors.length) {
		console.log("PARSE ERRORS:\n" + parseErrors.join("\n"));
	}

	if (expected.size !== corpus.expectedCount) {
		throw new Error(
			`${corpus.name}: baseline had ${expected.size} findings, expected ${corpus.expectedCount}`
		);
	}

	if (missing.length || extra.length || parseErrors.length) {
		throw new Error(`${corpus.name}: parity failed`);
	}
}

function corpora() {
	const fixtures = sorted(walk(join(root, "fixtures")));

	const selfGate = sorted(gateDirs.flatMap((d) => walk(join(root, d))));

	return [
		{ name: "dirty-corpus", expectedCount: 29, files: fixtures },
		{ name: "self-gate-177", expectedCount: 0, files: selfGate }
	];
}

function run(cmd, args, cwd) {
	const res = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

	if (res.error) {
		throw res.error;
	}

	return res;
}

function sorted(list) {
	return [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function walk(dir) {
	const out = [];

	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);

		if (entry.isDirectory()) {
			out.push(...walk(full));
		} else if (entry.name.endsWith(".ts")) {
			out.push(full);
		}
	}

	return out;
}
