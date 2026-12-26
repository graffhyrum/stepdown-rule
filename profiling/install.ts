import type { ContractRunnerDependencies } from "../src/file-contract/types/contract";
import type { ExecutionObserver, ExecutionSpan } from "../src/services/instrumentation";
import { FileService } from "../src/services/FileService";
import * as sink from "./profile-sink";

const observer: ExecutionObserver = {
	startSpan(span: ExecutionSpan) {
		const startNs = sink.beginSpan();

		return () => sink.endSpan(span.name, startNs, "variant" in span ? span.variant : undefined);
	}
};

export function install() {
	return {
		createFileService: (options) => new FileService(options, observer),
		observer
	} satisfies ContractRunnerDependencies;
}
