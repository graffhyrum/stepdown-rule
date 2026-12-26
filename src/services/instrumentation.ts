export type ExecutionSpan =
	| {
			name:
				| "pipeline.run"
				| "resolve_files"
				| "read_file"
				| "parse_content"
				| "build_rule_context"
				| "detect_circular_dependencies";
	  }
	| { name: "rule.analyze"; variant: string };

export interface ExecutionObserver {
	startSpan(span: ExecutionSpan): () => void;
}

export function withSpan<T>(
	observer: ExecutionObserver | undefined,
	span: ExecutionSpan,
	operation: () => T
) {
	const endSpan = observer?.startSpan(span);

	try {
		return operation();
	} finally {
		endSpan?.();
	}
}

export async function withAsyncSpan<T>(
	observer: ExecutionObserver | undefined,
	span: ExecutionSpan,
	operation: () => Promise<T>
) {
	const endSpan = observer?.startSpan(span);

	try {
		return await operation();
	} finally {
		endSpan?.();
	}
}
