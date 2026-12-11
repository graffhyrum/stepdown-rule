import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Process-level smoke only. The file-contract behaviours (baselines, renames,
// selection, usage errors) are asserted in-process in
// tests/contract-runner-in-process.test.ts and tests/file-contract-units.test.ts.
// Keep here only what needs a real process: CLI wiring and stdin scale.

const CLI = path.join(import.meta.dir, "..", "src", "cli.ts");

const dirtySource = `function hashPassword(password: string): string {
	return \`hashed_\${password}\`;
}
function validateEmail(email: string): boolean {
	return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
}
function createUser(email: string, password: string) {
	const hashed = hashPassword(password);
	return { email, password: hashed };
}
function _main() {
	const user = createUser("a@b.com", "x");
	return validateEmail(user.email);
}
const cleanData = (data: string): string => data.trim();
const _processData = (data: string) => cleanData(data).toUpperCase();
`;

const cleanSource = `function _main() {
	const user = createUser("a@b.com", "x");
	return validateEmail(user.email);
}
function createUser(email: string, password: string) {
	return { email, password: hashPassword(password) };
}
function validateEmail(email: string): boolean {
	return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
}
function hashPassword(password: string): string {
	return \`hashed_\${password}\`;
}
const _processData = (data: string) => cleanData(data).toUpperCase();
const cleanData = (data: string): string => data.trim();
`;

type RunResult = { exitCode: number; stdout: string; stderr: string };

async function runStepdown(
  cwd: string,
  args: string[],
  stdin?: string,
): Promise<RunResult> {
  const proc = Bun.spawn({
    cmd: ["bun", "run", CLI, ...args],
    cwd,
    env: { ...process.env, NO_COLOR: "1" },
    stdin: stdin === undefined ? "ignore" : new Blob([stdin]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exitCode, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return { exitCode, stdout, stderr };
}

async function initProject(root: string): Promise<void> {
  await mkdir(path.join(root, "src"), { recursive: true });
  await writeFile(path.join(root, "src", "clean.ts"), cleanSource);
  await writeFile(path.join(root, "src", "dirty-a.ts"), dirtySource);
  await writeFile(path.join(root, "src", "dirty-b.ts"), dirtySource);
}

function parseReport(stdout: string) {
  return JSON.parse(stdout) as {
    schema: string;
    tool: string;
    exitCode: number;
    ok: boolean;
    files: Array<{ path: string; violations: number; baseline: number; status: string }>;
    totals: { files: number; violations: number; failed: number };
  };
}

describe("file-scoped contract smoke", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "sd-contract-"));
    await initProject(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("full scan matches itself and empty files-from stdin", async () => {
    const full = await runStepdown(root, ["analyze", "--report", "json"]);
    const emptyList = await runStepdown(
      root,
      ["analyze", "--report", "json", "--files-from", "-"],
      "",
    );
    const fullReport = parseReport(full.stdout);
    const emptyReport = parseReport(emptyList.stdout);
    expect(emptyList.exitCode).toBe(full.exitCode);
    expect(emptyReport.exitCode).toBe(fullReport.exitCode);
    expect(emptyReport.files.map((f) => f.path).sort()).toEqual(
      fullReport.files.map((f) => f.path).sort(),
    );
  });

  it("scoped --files only reports the selected file", async () => {
    const dirtyOne = await runStepdown(root, [
      "analyze",
      "--report",
      "json",
      "--files",
      "src/dirty-a.ts",
    ]);
    const cleanOnly = await runStepdown(root, [
      "analyze",
      "--report",
      "json",
      "--files",
      "src/clean.ts",
    ]);
    const dirtyReport = parseReport(dirtyOne.stdout);
    const cleanReport = parseReport(cleanOnly.stdout);
    expect(dirtyOne.exitCode).toBe(1);
    expect(dirtyReport.totals.failed).toBe(1);
    expect(dirtyReport.files.some((f) => f.path === "src/dirty-b.ts")).toBe(false);
    expect(cleanOnly.exitCode).toBe(0);
    expect(cleanReport.files.some((f) => f.path.includes("dirty"))).toBe(false);
  });

  it("accepts a 2000-line files-from list on stdin", async () => {
    const lines: string[] = [];
    for (let i = 0; i < 1998; i++) lines.push("src/clean.ts");
    lines.push("src/does-not-exist.ts");
    lines.push("README.md");
    const stdin = `${lines.join("\n")}\n`;
    const many = await runStepdown(
      root,
      ["analyze", "--report", "json", "--files-from", "-"],
      stdin,
    );
    const single = await runStepdown(root, [
      "analyze",
      "--report",
      "json",
      "--files",
      "src/clean.ts",
    ]);
    const manyReport = parseReport(many.stdout);
    expect(many.exitCode).toBe(single.exitCode);
    expect(manyReport.files).toHaveLength(1);
    expect(manyReport.files[0]?.path).toBe("src/clean.ts");
  });

  it("missing-only scoped list exits 0 with files []", async () => {
    const missing = await runStepdown(root, [
      "analyze",
      "--report",
      "json",
      "--files",
      "src/does-not-exist.ts",
    ]);
    const report = parseReport(missing.stdout);
    expect(missing.exitCode).toBe(0);
    expect(report.files).toEqual([]);
  });

  it("doctor rejects contract flags with exit 2", async () => {
    const doctor = await runStepdown(root, ["doctor", "--files", "src/clean.ts"]);
    expect(doctor.exitCode).toBe(2);
  });

  it("agents analyze --report json is not rejected by agents envelope", async () => {
    const run = await runStepdown(root, [
      "agents",
      "analyze",
      "--report",
      "json",
      "--files",
      "src/clean.ts",
    ]);
    expect(run.exitCode).toBe(0);
    const report = parseReport(run.stdout);
    expect(report.schema).toBe("ts-quality/quality-report/v1");
  });
});
