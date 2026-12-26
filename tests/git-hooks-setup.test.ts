import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";
import { main as installHooks } from "../git-hooks/setup";
import { statOrNull } from "../test-support/quality-gate.harness.test";

describe("hook installation", () => {
	it("skips when .git is absent", async () => {
		const dir = await mkdtemp(join(tmpdir(), "hooks-missing-"));
		expect(await installHooks(dir)).toBe(0);
		expect(statOrNull(join(dir, ".git"))).toBeNull();
		await rm(dir, { recursive: true, force: true });
	});

	it("points core.hooksPath at .githooks", async () => {
		const dir = await mkdtemp(join(tmpdir(), "hooks-repo-"));
		const init = Bun.spawnSync(["git", "init"], { cwd: dir, stdout: "pipe", stderr: "pipe" });
		expect(init.exitCode).toBe(0);
		expect(await installHooks(dir)).toBe(0);
		const got = Bun.spawnSync(["git", "config", "--get", "core.hooksPath"], {
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(new TextDecoder().decode(got.stdout).trim()).toBe(".githooks");
		await rm(dir, { recursive: true, force: true });
	});
});
