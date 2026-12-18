import { resolve } from "node:path";
import { readOwned_src_doctor_mutate } from "../mutate/context";
import { ensureDir } from "../mutate/files";
import { acquireLock } from "../mutate/lock";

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
