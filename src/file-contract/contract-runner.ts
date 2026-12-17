import { executeContractRun } from "./run/contract-execute";
import { guardContractUsage } from "./run/contract-guard";
import { prepareContractRun } from "./run/contract-prepare";
import type { ContractInvocation } from "./types";

export type { ContractInvocation, ContractRunOptions } from "./types";

export async function runContractCommand(invocation: ContractInvocation): Promise<void> {
	if (guardContractUsage(invocation)) return;

	const prepared = await prepareContractRun(invocation);

	if (!prepared) return;

	await executeContractRun(prepared);
}
