import { readOwned_src_doctor_types } from "../../types";
import type { Finding, RunPaths } from "../../types";

export async function writeReport(
	run: RunPaths,
	findings: Finding[],
	exitCode: number,
	outcomes: Array<{
		findingId: string;
		fmId: string;
		fixed: boolean;
		skipped: boolean;
		reason?: string;
	}>
) {
	const report = {
		schemaVersion: 1,
		runId: readOwned_src_doctor_types(run, "runId"),
		exitCode,
		findings,
		fixes: outcomes
	};

	await Bun.write(
		readOwned_src_doctor_types(run, "reportJsonPath"),
		JSON.stringify(report, null, 2)
	);

	const md = `# Doctor run ${readOwned_src_doctor_types(run, "runId")}\n\nFindings: ${findings.length}\nExit: ${exitCode}\n`;

	await Bun.write(readOwned_src_doctor_types(run, "reportMdPath"), md);
}
