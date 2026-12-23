import { afterEach, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { CommanderError, type Command } from "commander";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildConfigFromCliSafe } from "../src/cli/io/runners/config";
import { prepareAnalyze } from "../src/cli/io/runners/prepare";
import { resolvePatterns } from "../src/cli/io/runners/patterns";
import { runAnalyze, runFix } from "../src/cli/io/runners/run";
import { createProgram } from "../src/cli/program";
import { registerDefaultRules } from "../src/engine/rules/shared/register-default-rules";
import { clear } from "../src/engine/registry";
import { InMemoryFileService } from "../src/services/InMemoryFileService";
import type { Config } from "../src/engine/types/config";
import { runCli, withCapturedIo, type CliRunResult } from "../test-support/cli-harness.test-utils";
const CLEAN = "export const value = 1;\n";
const VIOLATION = "function low() { return 1; }\nfunction high() { return low(); }\n";
const inMemoryConfig: Config = { ignore: [], json: false };
let tempDir: string;
let originalCwd: string;
beforeAll(() => {
    clear();
    registerDefaultRules();
});
beforeEach(() => {
    originalCwd = process.cwd();
    tempDir = mkdtempSync(join(tmpdir(), "stepdown-cli-wiring-"));
    mkdirSync(join(tempDir, "node_modules"));
    mkdirSync(join(tempDir, "src"));
    writeFileSync(join(tempDir, ".gitignore"), ".doctor/\n");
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
/**
 * runCli's harness drops captured IO when an action throws. Usage errors in
 * contract-runner hard-exit via process.exit, so stub that single process
 * control point, keep the throw inside withCapturedIo, and restore the spy.
 */
type CliRunWithExitResult = CliRunResult & {
    exitCalls: (number | undefined)[];
};
test("prepareAnalyze returns config, FileService and resolved files for matching patterns", async () => {
    writeSource("src/a.ts", CLEAN);
    writeSource("src/b.ts", CLEAN);
    const result = await prepareAnalyze(["src/*.ts"], {});
    expect(result.ok).toBe(true);
    if (!result.ok)
        return;
    expect(result.files).toEqual(["src/a.ts", "src/b.ts"]);
    expect(result.config.ignore).toEqual([]);
    expect(result.config.json).toBe(false);
    expect(result.config.enabledRuleIds).toBeUndefined();
    expect(await result.fileService.readFile("src/a.ts")).toBe(CLEAN);
});
test("prepareAnalyze resolves files and exposes the service used for fix preflight", async () => {
    writeSource("src/fix.ts", VIOLATION);
    const result = await prepareAnalyze(["src/fix.ts"], {});
    expect(result.ok).toBe(true);
    if (!result.ok)
        return;
    expect(result.files).toEqual(["src/fix.ts"]);
    expect(await result.fileService.readFile("src/fix.ts")).toBe(VIOLATION);
});
test("prepareAnalyze reports CONFIG_ERROR with a repair hint for invalid config", async () => {
    writeSource("src/a.ts", CLEAN);
    const badConfig = join(tempDir, "bad-rc.json");
    writeFileSync(badConfig, "{ broken");
    const result = await prepareAnalyze(["src/*.ts"], { config: badConfig });
    expect(result.ok).toBe(false);
    if (result.ok)
        return;
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.code).toBe("CONFIG_ERROR");
    expect(result.errors[0]?.message).toContain("Invalid JSON");
    expect(result.errors[0]?.hint).toBe("Fix .stepdownrc.json or pass --config with a valid JSON file.");
});
test("prepareAnalyze reports NO_FILES when the pattern matches nothing", async () => {
    writeSource("src/a.ts", CLEAN);
    const result = await prepareAnalyze(["src/missing/**/*.ts"], {});
    expect(result.ok).toBe(false);
    if (result.ok)
        return;
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.code).toBe("NO_FILES");
    expect(result.errors[0]?.message).toBe("No files matched: src/missing/**/*.ts");
});
test("buildConfigFromCliSafe parses rules, ignore and json options", async () => {
    const built = await buildConfigFromCliSafe({
        ignore: ["skip.ts"],
        json: true,
        rules: " stepdown , nested ",
    });
    expect("config" in built).toBe(true);
    if (!("config" in built))
        return;
    expect(built.config.ignore).toEqual(["skip.ts"]);
    expect(built.config.json).toBe(true);
    expect(built.config.enabledRuleIds).toEqual(["stepdown", "nested"]);
});
test("buildConfigFromCliSafe returns CONFIG_ERROR for a schema-invalid config", async () => {
    const badConfig = join(tempDir, "schema-rc.json");
    writeFileSync(badConfig, JSON.stringify({ ignore: 1 }));
    const built = await buildConfigFromCliSafe({ config: badConfig });
    expect("error" in built).toBe(true);
    if (!("error" in built))
        return;
    expect(built.error.code).toBe("CONFIG_ERROR");
    expect(built.error.message).toContain("Config validation failed");
});
test("resolvePatterns resolves matching in-memory files", async () => {
    const service = new InMemoryFileService({ "src/a.ts": CLEAN, "src/b.ts": CLEAN });
    const result = await resolvePatterns(service, ["src/**/*.ts"]);
    expect("files" in result).toBe(true);
    if (!("files" in result))
        return;
    expect(result.files).toEqual(["src/a.ts", "src/b.ts"]);
});
test("resolvePatterns reports NO_FILES with the shell-quoting hint", async () => {
    const service = new InMemoryFileService({ "src/a.ts": CLEAN });
    const result = await resolvePatterns(service, ["nope/**/*.ts"]);
    expect("error" in result).toBe(true);
    if (!("error" in result))
        return;
    expect(result.error.code).toBe("NO_FILES");
    expect(result.error.message).toBe("No files matched: nope/**/*.ts");
    expect(result.error.hint).toBe("Quote globs for the shell, e.g. 'src/**/*.ts'. Check --ignore patterns.");
});
test("resolvePatterns applies the service ignore patterns", async () => {
    const service = new InMemoryFileService({ "src/a.ts": CLEAN, "src/skip.ts": CLEAN }, { ignore: ["src/skip.ts"] });
    const result = await resolvePatterns(service, ["src/**/*.ts"]);
    expect("files" in result).toBe(true);
    if (!("files" in result))
        return;
    expect(result.files).toEqual(["src/a.ts"]);
});
test("runAnalyze and runFix use the supplied in-memory service and respect dryRun", async () => {
    const service = new InMemoryFileService({ "mem/sample.ts": VIOLATION });
    const analysis = await runAnalyze(["mem/*.ts"], inMemoryConfig, service, ["mem/sample.ts"]);
    expect(analysis).toHaveLength(1);
    expect(analysis[0]?.file).toBe("mem/sample.ts");
    expect((analysis[0]?.violations.length ?? 0) > 0).toBe(true);
    const preview = await runFix(["mem/*.ts"], inMemoryConfig, service, {
        resolvedFiles: ["mem/sample.ts"],
        dryRun: true,
    });
    expect(preview[0]?.fixed).toBe(true);
    expect(await service.readFile("mem/sample.ts")).toBe(VIOLATION);
    const applied = await runFix(["mem/*.ts"], inMemoryConfig, service, {
        resolvedFiles: ["mem/sample.ts"],
    });
    expect(applied[0]?.fixed).toBe(true);
    expect(await service.readFile("mem/sample.ts")).not.toBe(VIOLATION);
});
test("in-process doctor capabilities emits the contract on stdout", async () => {
    const result = await runCli(["doctor", "capabilities"]);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toBe("");
    const capabilities = JSON.parse(result.stdout) as {
        tool: string;
        doctorContractVersion: number;
        detectors: string[];
    };
    expect(capabilities.tool).toBe("stepdown-rule");
    expect(capabilities.doctorContractVersion).toBe(1);
    expect(capabilities.detectors).toContain("node_modules_missing");
});
test("in-process doctor health reports healthy when no high findings exist", async () => {
    const result = await runCli(["doctor", "health"]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toBe("healthy");
});
test("in-process doctor health reports unhealthy when node_modules is missing", async () => {
    rmSync(join(tempDir, "node_modules"), { recursive: true, force: true });
    const result = await runCli(["doctor", "health"]);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain("unhealthy:");
});
test("in-process doctor robot-docs emits the agent handbook", async () => {
    const result = await runCli(["doctor", "robot-docs"]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("# stepdown-rule doctor — agent handbook");
    expect(result.stdout).toContain("stepdown-rule doctor capabilities --json");
    expect(result.stdout).toContain("stepdown-rule doctor ls");
});
test("in-process doctor ls emits an empty run list in a clean directory", async () => {
    const result = await runCli(["doctor", "ls"]);
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([]);
});
test("in-process doctor ls lists a run created by a diagnose pass", async () => {
    writeSource("src/a.ts", CLEAN);
    const diagnose = await runCli(["doctor"]);
    expect([0, 1]).toContain(diagnose.exitCode);
    const result = await runCli(["doctor", "ls"]);
    expect(result.exitCode).toBe(0);
    const runs = JSON.parse(result.stdout) as {
        runId: string;
        actionCount: number;
    }[];
    expect(runs).toHaveLength(1);
    expect(runs[0]?.runId).toContain("__");
    expect(runs[0]?.actionCount).toBe(0);
});
test("doctor flag forms select the same modes as subcommand arguments", async () => {
    const capabilities = await runCli(["doctor", "--capabilities"]);
    expect(capabilities.exitCode).toBe(0);
    expect(JSON.parse(capabilities.stdout).tool).toBe("stepdown-rule");
    const health = await runCli(["doctor", "--health"]);
    expect(health.exitCode).toBe(0);
    expect(health.stdout.trim()).toBe("healthy");
    const docs = await runCli(["doctor", "--robot-docs"]);
    expect(docs.exitCode).toBe(0);
    expect(docs.stdout).toContain("agent handbook");
    const ls = await runCli(["doctor", "--ls"]);
    expect(ls.exitCode).toBe(0);
    expect(JSON.parse(ls.stdout)).toEqual([]);
});
test("repeated --files options report only the selected files", async () => {
    writeSource("src/selected-a.ts", VIOLATION);
    writeSource("src/selected-b.ts", VIOLATION);
    writeSource("src/unselected.ts", VIOLATION);
    const result = await runCli([
        "analyze",
        "--files",
        "src/selected-a.ts",
        "--files",
        "src/selected-b.ts",
        "--json",
    ]);
    expect(result.exitCode).toBe(1);
    const data = JSON.parse(result.stdout) as {
        file: string;
    }[];
    expect(data.map((d) => d.file).sort()).toEqual(["src/selected-a.ts", "src/selected-b.ts"]);
    expect(data.some((d) => d.file === "src/unselected.ts")).toBe(false);
});
test("repeated --files options deduplicate to a single reported file", async () => {
    writeSource("src/a.ts", VIOLATION);
    writeSource("src/b.ts", VIOLATION);
    const result = await runCli([
        "analyze",
        "--files",
        "src/a.ts",
        "--files",
        "src/a.ts",
        "--json",
    ]);
    expect(result.exitCode).toBe(1);
    const data = JSON.parse(result.stdout) as {
        file: string;
    }[];
    expect(data).toHaveLength(1);
    expect(data[0]?.file).toBe("src/a.ts");
});
const usageErrors = [
    {
        argv: ["analyze", "--seed", "--files", "src/a.ts"],
        message: "stepdown-rule: --seed requires a full scan with no file targeting",
    },
    {
        argv: ["analyze", "--seed", "--files-from", "src/list.txt"],
        message: "stepdown-rule: --seed requires a full scan with no file targeting",
    },
    {
        argv: ["analyze", "--seed", "--update-baseline"],
        message: "stepdown-rule: cannot combine --seed with --update-baseline",
    },
    {
        argv: ["analyze", "--files-from", "-", "--renames-from", "-"],
        message: "stepdown-rule: cannot read --files-from and --renames-from from stdin at the same time",
    },
];
for (const { argv, message } of usageErrors) {
    test(`${argv.join(" ")} emits the exact usage error`, async () => {
        const result = await runCliWithExitSpy(argv);
        // contract-runner hard-exits with 2; the CLI action turns the stubbed
        // exit into INTERNAL_ERROR, so both layers are observable in-process.
        expect(result.exitCalls[0]).toBe(2);
        expect(result.stderr.split("\n")[0]).toBe(message);
        expect(result.stdout.trim()).toBe("");
    });
}
test("agents analyze surfaces a hard-exit failure as an INTERNAL_ERROR envelope", async () => {
    writeSource("src/a.ts", CLEAN);
    const result = await runCliWithExitSpy(["agents", "analyze", "--seed", "--files", "src/a.ts"]);
    expect(result.exitCalls[0]).toBe(2);
    expect(result.exitCode).toBe(5);
    expect(result.stderr).toContain("stepdown-rule: --seed requires a full scan with no file targeting");
    expect(result.stderr).toContain("Report this issue with the command and file patterns used.");
    const envelope = JSON.parse(result.stdout) as {
        ok: boolean;
        command: string;
        exitCode: number;
        errors: {
            code: string;
        }[];
    };
    expect(envelope.ok).toBe(false);
    expect(envelope.command).toBe("agents/analyze");
    expect(envelope.exitCode).toBe(5);
    expect(envelope.errors[0]?.code).toBe("INTERNAL_ERROR");
});
test("agents fix surfaces a hard-exit failure as an INTERNAL_ERROR envelope", async () => {
    const result = await runCliWithExitSpy(["agents", "fix", "--seed", "--update-baseline"]);
    expect(result.exitCalls[0]).toBe(2);
    expect(result.exitCode).toBe(5);
    expect(result.stderr).toContain("stepdown-rule: cannot combine --seed with --update-baseline");
    const envelope = JSON.parse(result.stdout) as {
        ok: boolean;
        command: string;
        exitCode: number;
        errors: {
            code: string;
        }[];
    };
    expect(envelope.ok).toBe(false);
    expect(envelope.command).toBe("agents/fix");
    expect(envelope.exitCode).toBe(5);
    expect(envelope.errors[0]?.code).toBe("INTERNAL_ERROR");
});
test("agents schema unknown target reports USAGE with the allowed targets", async () => {
    const result = await runCli(["agents", "schema", "not-a-target"]);
    expect(result.exitCode).toBe(2);
    expect(result.stderr.split("\n")[0]).toBe("Unknown schema target: not-a-target");
    expect(result.stderr).toContain("Hint: Use one of: config, analyze-output, fix-output, rules");
});
async function runCliWithExitSpy(argv: string[]): Promise<CliRunWithExitResult> {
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
    for (const sub of command.commands) {
        applyExitOverride(sub);
    }
}
function writeSource(name: string, content: string): void {
    writeFileSync(join(tempDir, name), content);
}
