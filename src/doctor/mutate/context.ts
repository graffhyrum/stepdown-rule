import { dirname, relative, resolve } from "node:path";
import type { ActionRecord } from "../support/types";
import { atomicWriteFile, ensureDir, sha256Buffer } from "./files";
import { isPathAllowed } from "./paths";

export interface MutateContext {
	runId: string;
	runDir: string;
	actionsPath: string;
	backupsDir: string;
	allowedRoots: string[];
}

export async function mutate(
	ctx: MutateContext,
	targetPath: string,
	op: string,
	apply: (current: string) => string
) {
	if (!isPathAllowed(targetPath, ctx.allowedRoots)) {
		throw new Error(`mutate refused: path outside allowed roots: ${targetPath}`);
	}

	ensureDir(ctx.backupsDir);

	const rel = relative(process.cwd(), resolve(targetPath));
	const backupPath = resolve(ctx.backupsDir, rel);

	ensureDir(dirname(backupPath));

	let beforeHash = "";
	let current = "";

	try {
		const f = Bun.file(targetPath);

		if (await f.exists()) {
			current = await f.text();

			beforeHash = sha256Buffer(Buffer.from(current));

			await Bun.write(backupPath, f);
		} else {
			current = "";

			beforeHash = sha256Buffer(Buffer.from(""));

			await Bun.write(backupPath, "");
		}
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;

		current = "";

		beforeHash = sha256Buffer(Buffer.from(""));

		await Bun.write(backupPath, "");
	}

	const next = apply(current);
	const afterHash = sha256Buffer(Buffer.from(next));

	const record: ActionRecord = {
		path: targetPath,
		op,
		beforeHash,
		afterHash,
		timestamp: new Date().toISOString(),
		runId: ctx.runId
	};

	// WARNING: Log before writing; undo skips actions whose target still has beforeHash.
	await appendLine(ctx.actionsPath, `${JSON.stringify(record)}\n`);

	await atomicWriteFile(targetPath, next);

	return record;
}

async function appendLine(path: string, line: string) {
	ensureDir(dirname(path));

	await Bun.write(
		path,
		(await (async () => {
			const f = Bun.file(path);

			return (await f.exists()) ? await f.text() : "";
		})()) + line
	);
}

export function readOwned_src_doctor_mutate<T extends object, K extends keyof T>(value: T, key: K) {
	return value[key];
}
