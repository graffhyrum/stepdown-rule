import { open } from "node:fs/promises";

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
