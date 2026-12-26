import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const launcher = join(root, "blood-port", "bin", "stepdown-rule");
const sandbox = join(root, ".tmp-parity-globs");

const files = [
	"src/a.ts",
	"src/b.ts",
	"src/deep/c.ts",
	"src/deep/d.spec.ts",
	"tests/a.test.ts",
	"tests/b.test.ts",
	"lib/x.ts",
	"lib/y.ts",
	"root.ts"
];

const patterns = [
	"src/**",
	"**/*.spec.ts",
	"src/*.ts",
	"lib/{x,y}.ts",
	"tests/?.test.ts",
	"src/[ab].ts",
	"src/!(b).ts",
	"**/*.ts",
	"!src/a.ts",
	"lib/**",
	"root?.ts"
];

let pass = 0;

try {
	rmSync(sandbox, { recursive: true, force: true });

	for (const sub of files) {
		const full = join(sandbox, sub);

		mkdirSync(join(full, ".."), { recursive: true });

		writeFileSync(full, "export function f() {}\n");
	}

	const env = { ...process.env, PWD: sandbox };

	for (const ignore of patterns) {
		const args = [
			"analyze",
			"--format",
			"json",
			"src/**/*.ts",
			"tests/**/*.ts",
			"lib/**/*.ts",
			"root.ts",
			"--ignore",
			ignore
		];

		const ts = spawnSync("bun", [join(root, "src/cli.ts"), ...args], {
			cwd: sandbox,
			encoding: "utf8",
			env
		});

		const blood = spawnSync(launcher, args, { cwd: sandbox, encoding: "utf8", env });

		const ok =
			ts.status === blood.status && ts.stdout === blood.stdout && ts.stderr === blood.stderr;

		console.log(
			`${ignore.padEnd(20)} ${String(ts.status).padStart(3)}/${String(blood.status).padEnd(3)} ${ok ? "PASS" : "FAIL"}`
		);

		if (!ok)
			console.log(
				`  TS:   ${JSON.stringify(ts.stdout.slice(0, 180))}\n  Blood:${JSON.stringify(blood.stdout.slice(0, 180))}`
			);
		else pass += 1;
	}

	console.log(`${pass}/${patterns.length} glob parity checks passed`);

	if (pass !== patterns.length) process.exit(1);
} finally {
	rmSync(sandbox, { recursive: true, force: true });
}
