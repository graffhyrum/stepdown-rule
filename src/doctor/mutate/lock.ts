import { resolve } from "node:path";
import { open } from "node:fs/promises";
import { readOwned_src_doctor_mutate } from "./context";
import { ensureDir } from "./files";

const LOCK_PATH = resolve(".doctor", "doctor.lock");

export async function withDoctorLock(work: () => Promise<number>) {
	ensureDir(resolve(process.cwd(), ".doctor"));

	const lock = await acquireLock(LOCK_PATH);

	if (!lock) {
		console.error("concurrency lost: another doctor --fix is running");

		return 5;
	}

	try {
		return await work();
	} finally {
		await readOwned_src_doctor_mutate(lock, "release")();
	}
}

export async function acquireLock(lockPath: string) {
	try {
		const handle = await open(lockPath, "wx");

		await Bun.write(lockPath, String(process.pid));

		await handle.close();

		return {
			release: async () => {
				try {
					const owner = (await Bun.file(lockPath).text()).trim();

					if (owner === String(process.pid)) {
						await Bun.file(lockPath).delete();
					}
				} catch {}
			}
		};
	} catch {
		return null;
	}
}
