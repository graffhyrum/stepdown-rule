import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

runParity();

function runParity() {
	const root = resolve(import.meta.dirname, "..");
	const launcher = join(root, "blood-port", "bin", "stepdown-rule");
	const scratch = mkdtempSync(join(tmpdir(), "stepdown-blood-edges-"));

	const norm = (s) => s.replace(/"runId":\s*"[^"]*"/g, '"runId": "<runId>"');

	const cases = [
		["root-help", ["--help"]],
		["analyze-help", ["analyze", "--help"]],
		["fix-help", ["fix", "--help"]],
		["doctor-help", ["doctor", "--help"]],
		["agents-help", ["agents", "--help"]],
		["help-analyze", ["help", "analyze"]],
		["version", ["--version"]],
		["unknown-option", ["analyze", "--bogus"]],
		["unknown-command", ["bogus"]],
		["bad-format", ["analyze", "--format", "xml", "fixtures/clean.ts"]],
		["bad-rules", ["analyze", "--rules", "bogus", "fixtures/clean.ts"]],
		["report-json-plus-json", ["analyze", "--report", "json", "--json", "fixtures/clean.ts"]],
		["seed-plus-files", ["analyze", "--seed", "--files", "fixtures/clean.ts"]],
		["reject-broken-symlink", ["analyze", "--files", "missing.ts"]]
	];

	let pass = 0;

	try {
		const badCfg = join(scratch, "bad-config.json");

		writeFileSync(badCfg, "{ invalid json");

		const broken = join(scratch, "broken.ts");

		symlinkSync(join(scratch, "does-not-exist.ts"), broken);

		cases.push(["invalid-config", ["analyze", "--config", badCfg, "fixtures/clean.ts"]]);

		cases.push(["broken-symlink", ["analyze", "--files", broken]]);

		cases.push(["fix-parse-error", ["fix", broken]]);

		const numKey = join(scratch, "num-key.ts");

		writeFileSync(
			numKey,
			'const o = { 1e21: "a", 1e-7: "b", 0.00001: "c", 123456789012345678901: "d" };\n'
		);

		cases.push(["number-keys", ["analyze", "--format", "json", numKey]]);

		const memberPin = join(scratch, "member-pin.ts");

		writeFileSync(
			memberPin,
			"function outer() {\n\tconst obj = { helper: () => 1 };\n\tfunction helper() { return 2; }\n\treturn obj.helper();\n}\n"
		);

		cases.push(["nested-member-pin", ["analyze", "--format", "json", memberPin]]);

		const anonScope = join(scratch, "anon-scope.ts");

		writeFileSync(
			anonScope,
			'describe("suite", () => {\n\tfunction helper() { return 1; }\n\tconsole.log("logic");\n\treturn helper();\n});\n'
		);

		cases.push(["nested-anon-scope", ["analyze", "--format", "json", anonScope]]);

		for (const [name, args] of cases) {
			const inScratch = args.some((a) => a.startsWith(scratch));
			const cwd = inScratch ? scratch : root;
			const env = { ...process.env, PWD: cwd };

			const ts = spawnSync("bun", [join(root, "src/cli.ts")].concat(args), {
				cwd,
				encoding: "utf8",
				env
			});

			const blood = spawnSync(launcher, args, { cwd, encoding: "utf8", env });

			const ok =
				ts.status === blood.status &&
				norm(ts.stdout) === norm(blood.stdout) &&
				ts.stderr === blood.stderr;

			console.log(
				`${name.padEnd(24)} ${String(ts.status).padStart(3)}/${String(blood.status).padEnd(3)} ${ok ? "PASS" : "FAIL"}`
			);

			if (!ok) {
				if (norm(ts.stdout) !== norm(blood.stdout))
					console.log(
						`  stdout TS:   ${JSON.stringify(norm(ts.stdout).slice(0, 220))}\n  stdout Blood:${JSON.stringify(norm(blood.stdout).slice(0, 220))}`
					);

				if (ts.stderr !== blood.stderr)
					console.log(
						`  stderr TS:   ${JSON.stringify(ts.stderr.slice(0, 220))}\n  stderr Blood:${JSON.stringify(blood.stderr.slice(0, 220))}`
					);
			} else {
				pass += 1;
			}
		}

		console.log(`${pass}/${cases.length} edge parity checks passed`);

		if (pass !== cases.length) process.exit(1);
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}
