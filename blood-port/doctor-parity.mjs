import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

runParity();

function runParity() {
	const root = resolve(import.meta.dirname, "..");
	const launcher = join(root, "blood-port", "bin", "stepdown-rule");
	const scratch = mkdtempSync(join(tmpdir(), "stepdown-blood-doctor-"));

	const cases = [
		["capabilities", ["doctor", "capabilities"]],
		["capabilities-json", ["doctor", "capabilities", "--json"]],
		["health", ["doctor", "health"]],
		["health-json", ["doctor", "health", "--json"]],
		["ls", ["doctor", "ls"]],
		["ls-json", ["doctor", "ls", "--json"]],
		["gc-dry-run", ["doctor", "gc", "--dry-run"]],
		["gc-dry-run-json", ["doctor", "gc", "--dry-run", "--json"]],
		["explain", ["doctor", "explain"]],
		["undo-dry-run", ["doctor", "undo", "--dry-run"]],
		["doctor-quick", ["doctor", "--quick"]],
		["doctor-quick-json", ["doctor", "--quick", "--json"]]
	];

	const norm = (s) =>
		s
			.replace(/"runId":\s*"[^"]*"/g, '"runId": "<runId>"')
			.replace(/2026-12-\d+T[\dZ.]+__[a-z0-9]+/g, "<runId>")
			.replace(/\d+ runs in \.doctor\/runs\/\./g, "<N> runs in .doctor/runs/.");

	let pass = 0;

	try {
		for (const [name, args] of cases) {
			const ts = spawnSync("bun", ["src/cli.ts"].concat(args), {
				cwd: root,
				encoding: "utf8",
				env: { ...process.env, PWD: root }
			});

			const blood = spawnSync(launcher, args, {
				cwd: root,
				encoding: "utf8",
				env: { ...process.env, PWD: root }
			});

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
						`  stdout TS:   ${JSON.stringify(norm(ts.stdout).slice(0, 260))}\n  stdout Blood:${JSON.stringify(norm(blood.stdout).slice(0, 260))}`
					);

				if (ts.stderr !== blood.stderr)
					console.log(
						`  stderr TS:   ${JSON.stringify(ts.stderr.slice(0, 260))}\n  stderr Blood:${JSON.stringify(blood.stderr.slice(0, 260))}`
					);
			} else {
				pass += 1;
			}
		}

		console.log(`${pass}/${cases.length} doctor-mode parity checks passed`);

		if (pass !== cases.length) process.exit(1);
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}
