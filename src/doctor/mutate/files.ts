import { createHash } from "node:crypto";
import { mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";

export async function atomicWriteFile(path: string, content: string | Buffer) {
	const dir = dirname(path);

	ensureDir(dir);

	const tmp = `${path}.tmp.${process.pid}.${Date.now()}`;

	await Bun.write(tmp, content);

	renameSync(tmp, path);
}

export async function sha256File(path: string) {
	const buf = await Bun.file(path).arrayBuffer();

	return createHash("sha256").update(Buffer.from(buf)).digest("hex");
}

export function sha256Buffer(buf: Buffer) {
	return createHash("sha256").update(buf).digest("hex");
}

export function ensureDir(path: string) {
	mkdirSync(path, { recursive: true });
}
