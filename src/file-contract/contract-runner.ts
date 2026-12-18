import { executeContractRun } from "./run/contract-execute";
import { guardContractUsage } from "./run/contract-guard";
import { prepareContractRun } from "./run/contract-prepare";
import type { ContractInvocation } from "./types/contract";

export type { ContractInvocation, ContractRunOptions } from "./types/contract";

export async function runContractCommand(invocation: ContractInvocation) {
	if (guardContractUsage(invocation)) return;

	const prepared = await prepareContractRun(invocation);

	if (!prepared) return;

	await executeContractRun(prepared);
}
