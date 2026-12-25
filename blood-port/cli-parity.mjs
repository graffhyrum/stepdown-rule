import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const binary = join(root, "blood-port", "ps");
const bun = process.execPath;
const scratch = mkdtempSync(join(tmpdir(), "stepdown-parity-cli-"));

try {
	const listPath = join(scratch, "files.txt");

	writeFileSync(listPath, ["fixtures/clean.ts", "fixtures/stepdown-violation.ts", ""].join("\n"));

	const stdinList = ["fixtures/test-nested-violation.ts", "fixtures/test-circular.ts", ""].join(
		"\n"
	);

	const renamesPath = join(scratch, "renames.txt");

	writeFileSync(renamesPath, "fixtures/old.ts\tfixtures/clean.ts\n");

	const cfgDir = join(scratch, "cfg");

	mkdirSync(join(cfgDir, "src"), { recursive: true });

	copyFileSync(join(root, "fixtures/clean.ts"), join(cfgDir, "src/clean.ts"));

	copyFileSync(join(root, "fixtures/stepdown-violation.ts"), join(cfgDir, "src/dirty.ts"));

	const configPath = join(scratch, ".stepdownrc.json");

	writeFileSync(configPath, JSON.stringify({ ignore: ["src/dirty.ts"] }));

	const configOverridePath = join(scratch, "override.stepdownrc.json");

	writeFileSync(configOverridePath, JSON.stringify({ ignore: ["src/clean.ts"] }));

	const cases = [
		{ name: "clean-human", args: ["analyze", "--files", "fixtures/clean.ts"] },
		{ name: "dirty-human", args: ["analyze", "--files", "fixtures/stepdown-violation.ts"] },
		{
			name: "json-dirty",
			args: ["analyze", "--json", "--files", "fixtures/stepdown-violation.ts"]
		},
		{
			name: "format-json-clean",
			args: ["analyze", "--format", "json", "--files", "fixtures/clean.ts"]
		},
		{
			name: "agents-dirty",
			args: ["analyze", "--format", "agents", "--files", "fixtures/stepdown-violation.ts"]
		},
		{
			name: "agents-clean",
			args: ["analyze", "--format", "agents", "--files", "fixtures/clean.ts"]
		},
		{ name: "files-from-list", args: ["analyze", "--files-from", listPath] },
		{ name: "files-from-stdin-empty", args: ["analyze", "--files-from", "-"], stdin: "" },
		{
			name: "files-from-stdin-list",
			args: ["analyze", "--format", "json", "--files-from", "-"],
			stdin: stdinList
		},
		{
			name: "renames-from",
			args: [
				"analyze",
				"--format",
				"agents",
				"--files",
				"fixtures/clean.ts",
				"--renames-from",
				renamesPath
			]
		},
		{ name: "zero-match-glob", args: ["analyze", "fixtures/nope-*.ts"] },
		{
			name: "zero-match-glob-agents",
			args: ["analyze", "--format", "agents", "fixtures/nope-*.ts"]
		},
		{ name: "missing-only-list", args: ["analyze", "--files", "fixtures/does-not-exist.ts"] },
		{
			name: "missing-only-json",
			args: ["analyze", "--json", "--files", "fixtures/does-not-exist.ts"]
		},
		{
			name: "config-file-ignore",
			args: ["analyze", "--format", "json", "--config", configPath, "src/**/*.ts"],
			cwd: cfgDir
		},
		{
			name: "cli-ignore-overrides-config",
			args: [
				"analyze",
				"--format",
				"json",
				"--config",
				configOverridePath,
				"--ignore",
				"src/dirty.ts",
				"src/**/*.ts"
			],
			cwd: cfgDir
		},
		{ name: "circular-json", args: ["analyze", "--json", "--files", "fixtures/test-circular.ts"] },
		{
			name: "circular-agents",
			args: ["analyze", "--format", "agents", "--files", "fixtures/test-circular.ts"]
		},
		{ name: "verbose-circular", args: ["analyze", "-v", "--files", "fixtures/test-circular.ts"] },
		{
			name: "rules-stepdown",
			args: [
				"analyze",
				"--format",
				"json",
				"--rules",
				"stepdown",
				"--files",
				"fixtures/test-nested-violation.ts"
			]
		},
		{
			name: "rules-nested",
			args: [
				"analyze",
				"--format",
				"json",
				"--rules",
				"nested",
				"--files",
				"fixtures/stepdown-violation.ts"
			]
		},
		{ name: "default-full-scan", args: ["analyze"] }
	];

	let failed = 0;

	console.log("CASE                             EXIT(TS/BLOOD)  STDOUT  STDERR  RESULT");

	console.log("-".repeat(78));

	for (const c of cases) {
		const cwd = c.cwd ?? root;
		const ts = run(bun, [join(root, "src/cli.ts"), ...c.args], cwd, c.stdin);
		const blood = run(binary, c.args, cwd, c.stdin);
		const stdoutOk = norm(ts.stdout) === norm(blood.stdout);
		const stderrOk = norm(ts.stderr) === norm(blood.stderr);
		const exitOk = ts.status === blood.status;
		const ok = stdoutOk && stderrOk && exitOk;

		if (!ok) failed++;

		console.log(
			`${c.name.padEnd(32)} ${String(ts.status).padStart(3)}/${String(blood.status).padEnd(3)}          ` +
				`${stdoutOk ? "ok  " : "DIFF"}    ${stderrOk ? "ok  " : "DIFF"}    ${ok ? "PASS" : "FAIL"}`
		);

		if (!ok) {
			console.log(`  ts stdout: ${JSON.stringify(norm(ts.stdout).slice(0, 400))}`);

			console.log(`  bl stdout: ${JSON.stringify(norm(blood.stdout).slice(0, 400))}`);

			if (!stderrOk) {
				console.log(`  ts stderr: ${JSON.stringify(norm(ts.stderr))}`);

				console.log(`  bl stderr: ${JSON.stringify(norm(blood.stderr))}`);
			}
		}
	}

	console.log("-".repeat(78));

	console.log(`${cases.length - failed}/${cases.length} passed`);

	if (failed > 0) throw new Error(`${failed} CLI parity case(s) failed`);
} finally {
	rmSync(scratch, { recursive: true, force: true });
}

function norm(s) {
	return s.replaceAll("\r\n", "\n");
}

function run(cmd, args, cwd, stdin) {
	const res = spawnSync(cmd, args, {
		cwd,
		encoding: "utf8",
		input: stdin,
		env: { ...process.env, NO_COLOR: undefined },
		maxBuffer: 64 * 1024 * 1024
	});

	if (res.error) throw res.error;

	return res;
}
