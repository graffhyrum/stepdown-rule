import { statSync } from "node:fs";

export function clockOf(start: number, end: number) {
	const times = [start, end];
	let index = 0;

	return () => {
		const value = times[index] ?? end;

		index += 1;

		return value;
	};
}

export async function readMetric(path: string) {
	const line = (await Bun.file(path).text()).trim();

	return JSON.parse(line) as Record<string, unknown>;
}

export function statOrNull(path: string) {
	try {
		return statSync(path);
	} catch {
		return null;
	}
}
