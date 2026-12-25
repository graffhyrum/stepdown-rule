import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

const binary = join(root, "blood-port", "ps");

const cli = join(root, "src", "cli.ts");

const bun = process.execPath;

const CLEAN = `function high() { return low(); }
function low() { return 1; }
`;

const DIRTY = `function low() { return 1; }
function high() { return low(); }
`;

const DIRTY_TWO = `function low() { return 1; }
function mid() { return low(); }
function high() { return mid(); }
`;

const RUN_ID = /\d{4}-\d{2}-\d{2}T\d{9}Z__[0-9a-f]{6}/g;

const ISO_TS = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g;

const cases = [
	{
		name: "seed fresh",
		setup: baseProject,
		args: ["analyze", "--seed"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "seed existing",
		setup: (dir) => {
			baseProject(dir);

			write(join(dir, ".quality", "stepdown-rule-baseline.json"), baseline({ "src/dirty.ts": 1 }));
		},
		args: ["analyze", "--seed"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "update-baseline shrink",
		setup: (dir) => {
			baseProject(dir);

			write(
				join(dir, ".quality", "stepdown-rule-baseline.json"),
				baseline({
					"src/clean.ts": 5,
					"src/dirty.ts": 9,
					"src/dirty2.ts": 7
				})
			);
		},
		args: ["analyze", "--report", "json", "--update-baseline"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "update-baseline no baseline",
		setup: baseProject,
		args: ["analyze", "--report", "json", "--update-baseline"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "report json at baseline",
		setup: seedProject,
		args: ["analyze", "--report", "json"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "report json above baseline",
		setup: (dir) => {
			baseProject(dir);

			write(join(dir, ".quality", "stepdown-rule-baseline.json"), baseline({ "src/dirty.ts": 1 }));
		},
		args: ["analyze", "--report", "json"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "report json below baseline",
		setup: (dir) => {
			baseProject(dir);

			write(
				join(dir, ".quality", "stepdown-rule-baseline.json"),
				baseline({
					"src/dirty.ts": 5,
					"src/dirty2.ts": 5
				})
			);
		},
		args: ["analyze", "--report", "json"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "renames-from carry",
		setup: (dir) => {
			baseProject(dir);

			write(join(dir, ".quality", "stepdown-rule-baseline.json"), baseline({ "src/old.ts": 1 }));

			write(join(dir, "pairs.txt"), "src/old.ts\tsrc/clean.ts\n");
		},
		args: ["analyze", "--report", "json", "--files", "src/clean.ts", "--renames-from", "pairs.txt"],
		files: [".quality/stepdown-rule-baseline.json"]
	},
	{
		name: "zero-match glob with report json",
		setup: baseProject,
		args: ["analyze", "src/none-*.ts", "--report", "json"],
		files: []
	},
	{
		name: "doctor healthy",
		setup: doctorHealthy,
		args: ["doctor"],
		files: [],
		doctor: true
	},
	{
		name: "doctor --fix",
		setup: doctorFixable,
		args: ["doctor", "--fix"],
		files: [".gitignore"],
		doctor: true
	},
	{
		name: "doctor --fix --json",
		setup: doctorFixable,
		args: ["doctor", "--fix", "--json"],
		files: [".gitignore"],
		doctor: true
	},
	{
		name: "doctor with file-contract flags",
		setup: doctorHealthy,
		args: ["doctor", "--files", "src/clean.ts"],
		files: [],
		doctor: true
	},
	{
		name: "doctor --json --quick",
		setup: doctorBare,
		args: ["doctor", "--json", "--quick"],
		files: [],
		doctor: true
	},
	{
		name: "doctor --robot-triage --quick",
		setup: doctorBare,
		args: ["doctor", "--robot-triage", "--quick"],
		files: [],
		doctor: true
	}
];

const sandbox = mkdtempSync(join(tmpdir(), "stepdown-blood-support-"));

try {
	for (const c of cases) {
		const ts = execute([bun, cli, ...c.args], c);

		const blood = execute([binary, ...c.args], c);

		assert(ts, blood, c);

		console.log(`pass: ${c.name} (exit=${ts.status})`);
	}

	console.log(`ALL ${cases.length} SUPPORT PARITY CHECKS PASSED`);
} finally {
	rmSync(sandbox, { recursive: true, force: true });
}

function assert(ts, blood, c) {
	const problems = [];

	if (ts.status !== blood.status) {
		problems.push(`exit: ts=${ts.status} blood=${blood.status}`);
	}

	if (ts.stdout !== blood.stdout) {
		problems.push(
			`stdout:\n  ts=${JSON.stringify(ts.stdout)}\n  blood=${JSON.stringify(blood.stdout)}`
		);
	}

	if (ts.stderr !== blood.stderr) {
		problems.push(
			`stderr:\n  ts=${JSON.stringify(ts.stderr)}\n  blood=${JSON.stringify(blood.stderr)}`
		);
	}

	const keys = new Set([...Object.keys(ts.files), ...Object.keys(blood.files)]);

	for (const key of keys) {
		if (ts.files[key] !== blood.files[key]) {
			problems.push(
				`file ${key}:\n  ts=${JSON.stringify(ts.files[key])}\n  blood=${JSON.stringify(blood.files[key])}`
			);
		}
	}

	if (problems.length) {
		throw new Error(`parity failed: ${c.name}\n${problems.join("\n")}`);
	}
}

function execute(cmd, c) {
	reset(sandbox);

	c.setup(sandbox);

	const res = spawnSync(cmd[0], cmd.slice(1), {
		cwd: sandbox,
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
		env: { ...process.env, NO_COLOR: "1", PWD: sandbox }
	});

	if (res.error) {
		throw res.error;
	}

	const files = {};

	for (const rel of c.files) {
		try {
			files[rel] = norm(readFileSync(join(sandbox, rel), "utf8"), sandbox);
		} catch {
			files[rel] = "<MISSING>";
		}
	}

	if (c.doctor) {
		const runs = join(sandbox, ".doctor", "runs");

		try {
			for (const runId of readdirSync(runs)) {
				const normId = norm(runId, sandbox);

				for (const name of ["report.json", "report.md", "actions.jsonl"]) {
					try {
						files[`.doctor/runs/${normId}/${name}`] = norm(
							readFileSync(join(runs, runId, name), "utf8"),
							sandbox
						);
					} catch {
						files[`.doctor/runs/${normId}/${name}`] = "<MISSING>";
					}
				}

				const backups = join(runs, runId, "backups");

				try {
					for (const b of readdirSync(backups)) {
						files[`.doctor/runs/${normId}/backups/${b}`] = norm(
							readFileSync(join(backups, b), "utf8"),
							sandbox
						);
					}
				} catch {}
			}
		} catch {}
	}

	return {
		status: res.status,
		stdout: norm(res.stdout, sandbox),
		stderr: norm(res.stderr, sandbox),
		files
	};
}

function reset(dir) {
	rmSync(dir, { recursive: true, force: true });

	mkdirSync(dir, { recursive: true });
}

function norm(text, dir) {
	return String(text)
		.replaceAll(dir, "<SANDBOX>")
		.replace(RUN_ID, "<RUN_ID>")
		.replace(ISO_TS, "<TIMESTAMP>");
}

function seedProject(dir) {
	baseProject(dir);

	write(
		join(dir, ".quality", "stepdown-rule-baseline.json"),
		baseline({
			"src/dirty.ts": 1,
			"src/dirty2.ts": 2
		})
	);
}

function doctorHealthy(dir) {
	baseProject(dir, { gitignore: "node_modules\n.doctor/\n" });
}

function doctorFixable(dir) {
	baseProject(dir, { gitignore: "node_modules\n" });
}

function doctorBare(dir) {
	mkdirSync(join(dir, "src"), { recursive: true });

	write(join(dir, "src", "clean.ts"), CLEAN);
}

function baseProject(dir, { gitignore = "node_modules\n", dist = true } = {}) {
	mkdirSync(join(dir, "src"), { recursive: true });

	mkdirSync(join(dir, "node_modules"), { recursive: true });

	if (dist) {
		write(join(dir, "dist", "cli.js"), "export {};\n");
	}

	write(join(dir, ".gitignore"), gitignore);

	write(join(dir, "src", "clean.ts"), CLEAN);

	write(join(dir, "src", "dirty.ts"), DIRTY);

	write(join(dir, "src", "dirty2.ts"), DIRTY_TWO);
}

function baseline(files) {
	return `${JSON.stringify({ version: 1, files }, null, 2)}\n`;
}

function write(path, text) {
	mkdirSync(resolve(path, ".."), { recursive: true });

	writeFileSync(path, text);
}
