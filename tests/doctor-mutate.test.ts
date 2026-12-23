import { describe, expect, test } from "bun:test";
import {
	doctorTestDir,
	installDoctorInProcessHooks,
	makeMutateCtx,
} from "../test-support/doctor-in-process.harness.test";

installDoctorInProcessHooks();
import {
	existsSync,
	lstatSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { acquireLock } from "../src/doctor/mutate/lock";
import { atomicWriteFile, ensureDir, sha256Buffer, sha256File } from "../src/doctor/mutate/files";
import { isPathAllowed } from "../src/doctor/mutate/paths";
import { mutate } from "../src/doctor/mutate/context";

describe("mutate", () => {
	test("rejects paths outside the allowed roots", async () => {
		const ctx = await makeMutateCtx();
		expect(isPathAllowed(join(doctorTestDir, "ok.txt"), [doctorTestDir])).toBe(true);
		expect(isPathAllowed(join(tmpdir(), "outside.txt"), [doctorTestDir])).toBe(false);
		expect(mutate(ctx, join(tmpdir(), "outside.txt"), "append", (s) => `${s}x`)).rejects.toThrow(
			"mutate refused: path outside allowed roots",
		);
	});

	test("transforms an existing file, backs it up and appends an action", async () => {
		const ctx = await makeMutateCtx();
		const target = join(doctorTestDir, "target.txt");
		writeFileSync(target, "old");
		const record = await mutate(ctx, target, "replace", (current) => `${current}-new`);
		expect(readFileSync(target, "utf8")).toBe("old-new");
		expect(record.path).toBe(target);
		expect(record.op).toBe("replace");
		expect(record.beforeHash).toBe(sha256Buffer(Buffer.from("old")));
		expect(record.afterHash).toBe(sha256Buffer(Buffer.from("old-new")));
		expect(await sha256File(target)).toBe(record.afterHash);
		expect(readFileSync(join(ctx.backupsDir, "target.txt"), "utf8")).toBe("old");
		const rows = readFileSync(ctx.actionsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
		expect(rows).toEqual([record]);
	});

	test("a missing target is backed up as empty and transformed from empty input", async () => {
		const ctx = await makeMutateCtx();
		const target = join(doctorTestDir, "nested", "created.txt");
		let seen = "not called";
		const record = await mutate(ctx, target, "create", (current) => {
			seen = current;
			return "created";
		});
		expect(seen).toBe("");
		expect(readFileSync(target, "utf8")).toBe("created");
		expect(readFileSync(join(ctx.backupsDir, "nested", "created.txt"), "utf8")).toBe("");
		expect(record.beforeHash).toBe(sha256Buffer(Buffer.from("")));
	});

	test("a second mutate appends another JSONL record", async () => {
		const ctx = await makeMutateCtx();
		const target = join(doctorTestDir, "target.txt");
		writeFileSync(target, "a");
		await mutate(ctx, target, "one", (s) => `${s}1`);
		await mutate(ctx, target, "two", (s) => `${s}2`);
		const rows = readFileSync(ctx.actionsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
		expect(rows.map((r) => r.op)).toEqual(["one", "two"]);
		expect(readFileSync(target, "utf8")).toBe("a12");
	});

	test("atomicWriteFile creates parent dirs and leaves no temp file", async () => {
		const target = join(doctorTestDir, "deep", "nested", "file.txt");
		await atomicWriteFile(target, "payload");
		expect(readFileSync(target, "utf8")).toBe("payload");
		expect(readdirSync(dirname(target)).some((n) => n.includes(".tmp."))).toBe(false);
		await atomicWriteFile(target, Buffer.from("buffer payload"));
		expect(readFileSync(target, "utf8")).toBe("buffer payload");
	});

	test("sha256Buffer and sha256File match known digests", async () => {
		const digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
		expect(sha256Buffer(Buffer.from("abc"))).toBe(digest);
		const target = join(doctorTestDir, "abc.txt");
		writeFileSync(target, "abc");
		expect(await sha256File(target)).toBe(digest);
	});

	test("ensureDir is idempotent", () => {
		const nested = join(doctorTestDir, "a", "b", "c");
		ensureDir(nested);
		ensureDir(nested);
		expect(lstatSync(nested).isDirectory()).toBe(true);
	});

	test("acquireLock is exclusive and release removes the lock", async () => {
		const lockPath = join(doctorTestDir, "doctor.lock");
		const lock = await acquireLock(lockPath);
		expect(lock).not.toBeNull();
		expect(readFileSync(lockPath, "utf8")).toBe(String(process.pid));
		expect(await acquireLock(lockPath)).toBeNull();
		await lock?.release();
		expect(existsSync(lockPath)).toBe(false);
		const second = await acquireLock(lockPath);
		expect(second).not.toBeNull();
		// release is a no-op if the lock was already removed externally
		rmSync(lockPath);
		await second?.release();
		expect(existsSync(lockPath)).toBe(false);
	});
});

