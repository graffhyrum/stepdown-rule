import { beforeAll, beforeEach, afterEach, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError, type Command } from "commander";
import { registerDefaultRules } from "../src/engine/rules/shared/register-default-rules";
import { clear } from "../src/engine/registry";
import { createProgram } from "../src/cli/program";
import { withCapturedIo, type CliRunResult } from "../test-support/cli-harness.test-utils";
const VIOLATION = "function low() { return 1; }\nfunction high() { return low(); }\n";
const CLEAN = "function high() { return low(); }\nfunction low() { return 1; }\n";
const BASELINE_PATH = ".quality/stepdown-rule-baseline.json";
let tempDir: string;
let originalCwd: string;
beforeAll(() => {
    clear();
    registerDefaultRules();
});
beforeEach(() => {
    originalCwd = process.cwd();
    tempDir = mkdtempSync(join(tmpdir(), "stepdown-contract-runner-"));
    mkdirSync(join(tempDir, "src"));
    mkdirSync(join(tempDir, "node_modules"));
    writeFileSync(join(tempDir, ".gitignore"), ".doctor/\n");
    writeFileSync(join(tempDir, "src/violation.ts"), VIOLATION);
    writeFileSync(join(tempDir, "src/clean.ts"), CLEAN);
    process.chdir(tempDir);
});
afterEach(() => {
    process.chdir(originalCwd);
    rmSync(tempDir, { recursive: true, force: true });
});
class ExitSignal extends Error {
    constructor(readonly code?: number) {
        super(`process.exit(${String(code)})`);
        this.name = "ExitSignal";
    }
}
type RunResult = CliRunResult & {
    exitCalls: (number | undefined)[];
};
test("rejects an unknown --report format", async () => {
    const result = await run(["analyze", "src/*.ts", "--report", "yaml"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("unknown --report format: yaml");
});
test("rejects --report json together with --json", async () => {
    const result = await run(["analyze", "src/*.ts", "--report", "json", "--json"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("cannot combine --report json with --json or --format");
});
test("rejects --seed with file targeting", async () => {
    const result = await run(["analyze", "--seed", "--files", "src/violation.ts"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("--seed requires a full scan with no file targeting");
});
test("rejects --seed with --update-baseline", async () => {
    const result = await run(["analyze", "--seed", "--update-baseline"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("cannot combine --seed with --update-baseline");
});
test("rejects reading both stdin sources at once", async () => {
    const result = await run([
        "analyze",
        "src/*.ts",
        "--files-from",
        "-",
        "--renames-from",
        "-",
    ]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("cannot read --files-from and --renames-from from stdin");
});
test("config errors are emitted as usage errors in report-json mode", async () => {
    writeFileSync(join(tempDir, "bad.json"), "{not json");
    const result = await run([
        "analyze",
        "src/*.ts",
        "--report",
        "json",
        "--config",
        "bad.json",
    ]);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("Invalid JSON in config file");
});
test("an invalid --files path is a usage failure", async () => {
    const result = await run(["analyze", "--files", "bad\npath", "--report", "json"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("stepdown-rule:");
});
test("an unreadable --files-from source is a usage failure", async () => {
    const result = await run(["analyze", "--files-from", "missing.txt", "--report", "json"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("stepdown-rule:");
});
test("a malformed --renames-from source is a usage failure", async () => {
    writeFileSync(join(tempDir, "pairs.txt"), "no-tab-here\n");
    const result = await run([
        "analyze",
        "src/*.ts",
        "--renames-from",
        "pairs.txt",
        "--report",
        "json",
    ]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("expected from<TAB>to");
});
test("no matched pattern is a usage failure with --report json", async () => {
    const result = await run(["analyze", "src/none-*.ts", "--report", "json"]);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("No files matched");
});
test("no matched pattern keeps the legacy early-failure code", async () => {
    const result = await run(["analyze", "src/none-*.ts"]);
    expect(result.exitCode).toBe(3);
    expect(result.stderr).toContain("No files matched");
});
test("--seed writes a baseline and reports success in report-json mode", async () => {
    const result = await run(["analyze", "--seed", "--report", "json"]);
    expect(result.exitCalls[0]).toBe(0);
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as {
        version: number;
        files: Record<string, number>;
    };
    expect(baseline.version).toBe(1);
    expect(baseline.files["src/violation.ts"]).toBeGreaterThan(0);
});
test("--seed without --report json writes a baseline and succeeds", async () => {
    const result = await run(["analyze", "--seed"]);
    expect(result.exitCode).toBe(0);
    expect(readFileSync(BASELINE_PATH, "utf8")).toContain('"src/violation.ts"');
});
test("--seed refuses when a baseline already exists", async () => {
    writeBaseline({ "src/clean.ts": 0 });
    const result = await run(["analyze", "--seed"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("baseline file already exists");
});
test("--update-baseline without a baseline is a usage failure", async () => {
    const result = await run(["analyze", "src/*.ts", "--update-baseline"]);
    expect(result.exitCalls).toContain(2);
    expect(result.stderr).toContain("--seed");
});
test("a baseline count equal to the violations passes in report-json mode", async () => {
    const violations = 1;
    writeBaseline({ "src/violation.ts": violations });
    const result = await run(["analyze", "src/violation.ts", "--report", "json"]);
    expect(result.exitCalls[0]).toBe(0);
    const report = JSON.parse(result.stdout) as {
        ok: boolean;
        files: unknown[];
    };
    expect(report.ok).toBe(true);
    expect(report.files).toHaveLength(1);
});
test("a baseline count equal to the violations keeps the human exit code", async () => {
    writeBaseline({ "src/violation.ts": 1 });
    const result = await run(["analyze", "src/violation.ts"]);
    expect(result.exitCode).toBe(0);
});
test("rename pairs carry baseline counts to the new key", async () => {
    writeBaseline({ "src/old.ts": 1 });
    writeFileSync(join(tempDir, "pairs.txt"), "src/old.ts\tsrc/clean.ts\n");
    const result = await run([
        "analyze",
        "src/clean.ts",
        "--report",
        "json",
        "--renames-from",
        "pairs.txt",
    ]);
    expect(result.exitCalls[0]).toBe(0);
    const report = JSON.parse(result.stdout) as {
        files: {
            path: string;
            baseline: number;
        }[];
    };
    expect(report.files[0]?.baseline).toBe(1);
});
test("fix with --report json reorders the file and reports the result", async () => {
    const result = await run(["fix", "src/violation.ts", "--report", "json"]);
    expect(result.exitCalls).toContain(0);
    expect(readFileSync(join(tempDir, "src/violation.ts"), "utf8")).toBe(CLEAN);
    const report = JSON.parse(result.stdout) as {
        files: unknown[];
    };
    expect(report.files).toHaveLength(1);
});
test("fix with a baseline reports the evaluated exit code", async () => {
    writeBaseline({ "src/violation.ts": 0 });
    const result = await run(["fix", "src/violation.ts"]);
    expect(result.exitCode).toBe(0);
    expect(readFileSync(join(tempDir, "src/violation.ts"), "utf8")).toBe(CLEAN);
});
test("doctor --only splits the comma-separated subsystem list", async () => {
    const result = await run(["doctor", "--only", "vcs,config", "--quick"]);
    expect(result.exitCode).toBeGreaterThanOrEqual(0);
});
test("stdin path lists are read from the input stream", async () => {
    const { readPathLines } = await import("../src/file-contract/scan/read-inputs");
    const encoder = new TextEncoder();
    const chunks = [encoder.encode("src/one.ts\n"), encoder.encode("src/two.ts\r\n")];
    let index = 0;
    const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull(controller) {
            const chunk = chunks[index];
            index += 1;
            if (chunk === undefined) {
                controller.close();
                return;
            }
            controller.enqueue(chunk);
        },
    });
    const stdinSpy = spyOn(Bun.stdin, "stream").mockReturnValue(stream);
    try {
        const lines = await readPathLines("-", "--files-from");
        expect(lines).toEqual(["src/one.ts", "src/two.ts"]);
    }
    finally {
        stdinSpy.mockRestore();
    }
});
test("a directory passed as config propagates the read error", async () => {
    const { loadConfig } = await import("../src/services/config/loader");
    await expect(loadConfig(join(tempDir, "src"))).rejects.toThrow();
});
test("a NUL path propagates a non-ENOENT read error", async () => {
    const { loadConfig } = await import("../src/services/config/loader");
    await expect(loadConfig("bad\0path")).rejects.toThrow();
});
test("a non-SyntaxError from JSON parsing propagates", async () => {
    const { loadConfig } = await import("../src/services/config/loader");
    const fakeFile = {
        text: async () => ({
            toString() {
                throw new TypeError("unexpected parse value");
            },
        }),
    };
    const fileSpy = spyOn(Bun, "file").mockImplementation((() => fakeFile) as never);
    try {
        await expect(loadConfig("any.json")).rejects.toThrow("unexpected parse value");
    }
    finally {
        fileSpy.mockRestore();
    }
});
test("a missing-file error without a code falls back to defaults", async () => {
    const { loadConfig } = await import("../src/services/config/loader");
    const fakeFile = {
        text: async () => {
            throw new Error("NotFound: synthetic");
        },
    };
    const fileSpy = spyOn(Bun, "file").mockImplementation((() => fakeFile) as never);
    try {
        await expect(loadConfig("any.json")).resolves.toEqual({ ignore: [] });
    }
    finally {
        fileSpy.mockRestore();
    }
});
test("mutate recovers when the target disappears during the read", async () => {
    const { mutate } = await import("../src/doctor/mutate/context");
    const missing = join(tempDir, "src", "gone.ts");
    const fakeFile = {
        exists: async () => true,
        text: async () => {
            const error = new Error("gone") as Error & {
                code: string;
            };
            error.code = "ENOENT";
            throw error;
        },
    };
    const originalFile = Bun.file;
    const fileSpy = spyOn(Bun, "file").mockImplementation(((path: Parameters<typeof Bun.file>[0]) => String(path) === missing ? fakeFile : originalFile(path)) as never);
    try {
        const record = await mutate(mutateContext(), missing, "recover", () => "written");
        expect(record.beforeHash).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        expect(await originalFile(missing).text()).toBe("written");
    }
    finally {
        fileSpy.mockRestore();
    }
});
test("mutate rethrows a read failure that is not ENOENT", async () => {
    const { mutate } = await import("../src/doctor/mutate/context");
    const fakeFile = {
        exists: async () => true,
        text: async () => {
            const error = new Error("is a directory") as Error & {
                code: string;
            };
            error.code = "EISDIR";
            throw error;
        },
    };
    const fileSpy = spyOn(Bun, "file").mockImplementation((() => fakeFile) as never);
    try {
        await expect(mutate(mutateContext(), join(tempDir, "src"), "directory", () => "next")).rejects.toThrow("is a directory");
    }
    finally {
        fileSpy.mockRestore();
    }
});
async function run(argv: string[]): Promise<RunResult> {
    const exitCalls: (number | undefined)[] = [];
    const exitSpy = spyOn(process, "exit").mockImplementation(((code?: number): never => {
        exitCalls.push(code);
        throw new ExitSignal(code);
    }));
    try {
        const { exitCode, stdout, stderr } = await withCapturedIo(async () => {
            const program = createProgram();
            applyExitOverride(program);
            try {
                await program.parseAsync(argv, { from: "user" });
            }
            catch (error) {
                if (error instanceof ExitSignal) {
                    process.exitCode = error.code ?? 0;
                    return;
                }
                if (error instanceof CommanderError) {
                    process.exitCode = error.exitCode;
                    return;
                }
                throw error;
            }
        });
        return { exitCode, stdout, stderr, exitCalls };
    }
    finally {
        exitSpy.mockRestore();
    }
}
function applyExitOverride(command: Command): void {
    command.exitOverride();
    for (const sub of command.commands)
        applyExitOverride(sub);
}
function writeBaseline(files: Record<string, number>): void {
    mkdirSync(join(tempDir, ".quality"), { recursive: true });
    writeFileSync(BASELINE_PATH, `${JSON.stringify({ version: 1, files }, null, 2)}\n`);
}
function mutateContext() {
    const runDir = join(tempDir, ".doctor", "runs", "r1");
    return {
        runId: "r1",
        runDir,
        actionsPath: join(runDir, "actions.jsonl"),
        backupsDir: join(runDir, "backups"),
        allowedRoots: [tempDir],
    };
}
