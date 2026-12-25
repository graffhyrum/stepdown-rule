import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const launcher = join(root, "blood-port", "bin", "stepdown-rule");
const scratch = join(root, ".tmp-parity-printer");
const tsDir = join(scratch, "ts");
const bloodDir = join(scratch, "blood");

rmSync(scratch, { recursive: true, force: true });

mkdirSync(scratch, { recursive: true });

spawnSync("bun", ["blood-port/gen-corpus.mjs", tsDir], { cwd: root, stdio: "inherit" });

cpSync(tsDir, bloodDir, { recursive: true });

try {
	const files = readdirSync(tsDir)
		.filter((f) => f.endsWith(".ts"))
		.sort();

	const tsEnv = { ...process.env, PWD: tsDir };
	const bloodEnv = { ...process.env, PWD: bloodDir };

	const ts = spawnSync("bun", [join(root, "src/cli.ts"), "fix", "--json", ...files], {
		cwd: tsDir,
		encoding: "utf8",
		env: tsEnv
	});

	const blood = spawnSync(launcher, ["fix", "--json", ...files], {
		cwd: bloodDir,
		encoding: "utf8",
		env: bloodEnv
	});

	let diffs = 0;

	for (const f of files) {
		const a = readFileSync(join(tsDir, f), "utf8");
		const b = readFileSync(join(bloodDir, f), "utf8");

		if (a !== b) {
			diffs += 1;

			if (diffs <= 3)
				console.log(`DIFF ${f}\n--- TS ---\n${a.slice(0, 400)}\n--- BLOOD ---\n${b.slice(0, 400)}`);
		}
	}

	console.log(
		`files=${files.length} byte_diffs=${diffs} exit=${ts.status}/${blood.status} stdout_eq=${ts.stdout === blood.stdout} stderr_eq=${ts.stderr === blood.stderr}`
	);

	if (ts.stdout !== blood.stdout) {
		console.log("TS stdout:", ts.stdout.slice(0, 500));

		console.log("Blood stdout:", blood.stdout.slice(0, 500));
	}

	if (
		diffs ||
		ts.status !== blood.status ||
		ts.stdout !== blood.stdout ||
		ts.stderr !== blood.stderr
	)
		process.exit(1);
} finally {
	rmSync(scratch, { recursive: true, force: true });
}
