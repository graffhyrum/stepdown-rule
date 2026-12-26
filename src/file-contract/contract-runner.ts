import { executeContractRun } from "./run/contract-execute";
import { guardContractUsage } from "./run/contract-usage";
import { prepareContractRun } from "./run/contract-prepare";
import type { ContractInvocation, ContractRunnerDependencies } from "./types/contract";

export type {
	ContractInvocation,
	ContractRunOptions,
	ContractRunnerDependencies
} from "./types/contract";

export async function runContractCommand(
	invocation: ContractInvocation,
	dependencies: ContractRunnerDependencies = {}
) {
	if (guardContractUsage(invocation)) return;

	const prepared = await prepareContractRun(invocation, dependencies);

	if (!prepared) return;

	await executeContractRun(prepared);
}
