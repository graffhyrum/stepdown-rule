import { diagnose, detectContextFor, needsFixLock } from "../support/mode-diagnose";
import type { DoctorOptions } from "../types";
import { withDoctorLock } from "../support/doctor-lock";

export async function runDiagnose(options: DoctorOptions) {
	const detectCtx = detectContextFor(options);

	if (!needsFixLock(options)) return diagnose(options, detectCtx);

	return withDoctorLock(() => diagnose(options, detectCtx));
}
