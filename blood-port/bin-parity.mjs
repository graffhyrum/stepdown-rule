import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const launcher = join(root, "blood-port", "bin", "stepdown-rule");
const scratch = mkdtempSync(join(tmpdir(), "stepdown-blood-bin-"));

const cases = [
	["analyze-clean", ["analyze", "fixtures/clean.ts"]],
	["analyze-dirty-json", ["analyze", "--json", "fixtures/stepdown-violation.ts"]],
	["analyze-agents", ["analyze", "--format", "agents", "fixtures/stepdown-violation.ts"]],
	["fix-dry-run-json", ["fix", "--dry-run", "--json", "fixtures/stepdown-violation.ts"]],
	["report-json", ["analyze", "--report", "json", "fixtures/clean.ts"]],
	["doctor-json-quick", ["doctor", "--json", "--quick"]],
	["help", ["--help"]],
	["version", ["--version"]],
	["zero-match-glob", ["analyze", "fixtures/nonexistent-*.ts"]]
];

let pass = 0;

try {
	for (const [name, args] of cases) {
		const ts = spawnSync("bun", ["src/cli.ts"].concat(args), { cwd: root, encoding: "utf8" });
		const blood = spawnSync(launcher, args, { cwd: root, encoding: "utf8" });

		const norm = (s) =>
			s
				.replace(/"runId":\s*"[^"]*"/g, '"runId": "<runId>"')
				.replace(/\d+ runs in \.doctor\/runs\/\./g, "<N> runs in .doctor/runs/.");

		const ok =
			ts.status === blood.status &&
			norm(ts.stdout) === norm(blood.stdout) &&
			ts.stderr === blood.stderr;

		console.log(
			`${name.padEnd(24)} ${String(ts.status).padStart(3)}/${String(blood.status).padEnd(3)} ${ok ? "PASS" : "FAIL"}`
		);

		if (!ok) {
			if (ts.stdout !== blood.stdout)
				console.log(
					`  stdout TS:   ${JSON.stringify(ts.stdout.slice(0, 300))}\n  stdout Blood:${JSON.stringify(blood.stdout.slice(0, 300))}`
				);

			if (ts.stderr !== blood.stderr)
				console.log(
					`  stderr TS:   ${JSON.stringify(ts.stderr.slice(0, 300))}\n  stderr Blood:${JSON.stringify(blood.stderr.slice(0, 300))}`
				);
		} else {
			pass += 1;
		}
	}

	console.log(`${pass}/${cases.length} bin parity checks passed`);

	if (pass !== cases.length) process.exit(1);
} finally {
	rmSync(scratch, { recursive: true, force: true });
}
