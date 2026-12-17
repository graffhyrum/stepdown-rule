export const METRICS_PATH = ".vet-metrics.jsonl";

export type PreCommitMetric = {
	timestamp: string;
	hook: "pre-commit";
	durationMs: number;
	fileCount: number;
	exitCode: number;
	failedStep: string | null;
};

export type PushMetric = {
	timestamp: string;
	hook: string;
	durationMs: number;
	exitCode: number;
};

export async function appendMetric(
	path: string,
	record: PreCommitMetric | PushMetric,
): Promise<void> {
	const line = `${JSON.stringify(record)}\n`;
	const file = Bun.file(path);

	const prior = (await file.exists()) ? await file.text() : "";

	const body = prior.length === 0 || prior.endsWith("\n") ? prior : `${prior}\n`;

	await Bun.write(path, `${body}${line}`);
}
