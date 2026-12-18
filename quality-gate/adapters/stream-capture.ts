export type StreamCaptureResult =
	| { readonly ok: true; readonly text: string }
	| { readonly ok: false; readonly text: string; readonly error: unknown };

export type StreamCapture = {
	readonly wait: (timeoutMs: number | null) => Promise<StreamCaptureResult>;
};

type ByteStreamReader = {
	read: () => Promise<{ readonly done: boolean; readonly value?: Uint8Array }>;
	cancel: () => Promise<unknown>;
};

type WaitWithTimeoutInput = {
	readonly reader: ByteStreamReader;
	readonly finished: Promise<StreamCaptureResult>;
	readonly parts: readonly string[];
	readonly timeoutMs: number;
};

export function startStreamCapture(stream: ReadableStream<Uint8Array> | number | null | undefined) {
	if (stream == null || typeof stream === "number") {
		return { wait: () => Promise.resolve({ ok: true, text: "" }) } satisfies StreamCapture;
	}

	const parts: string[] = [];
	const decoder = new TextDecoder();
	const reader = stream.getReader();
	const finished = drainReader(reader, decoder, parts);

	return {
		wait: (timeoutMs) =>
			timeoutMs === null ? finished : waitWithTimeout({ reader, finished, parts, timeoutMs })
	} satisfies StreamCapture;
}

function waitWithTimeout({ reader, finished, parts, timeoutMs }: WaitWithTimeoutInput) {
	return new Promise<StreamCaptureResult>((resolve) => {
		let settled = false;
		let timer: ReturnType<typeof setTimeout>;

		const finish = (result: StreamCaptureResult) => {
			if (settled) return;

			settled = true;

			clearTimeout(timer);

			resolve(result);
		};

		timer = setTimeout(() => {
			void reader.cancel().then(
				() => {
					finish({ ok: true, text: parts.join("") });
				},
				(error: unknown) => {
					finish({ ok: false, text: parts.join(""), error });
				}
			);
		}, timeoutMs);

		void finished.then(finish, (error: unknown) => {
			finish({ ok: false, text: parts.join(""), error });
		});
	});
}

async function drainReader(reader: ByteStreamReader, decoder: TextDecoder, parts: string[]) {
	try {
		while (true) {
			const { done, value } = await reader.read();

			if (done) break;

			if (value !== undefined) parts.push(decoder.decode(value, { stream: true }));
		}

		const tail = decoder.decode();

		if (tail.length > 0) parts.push(tail);

		return { ok: true, text: parts.join("") } satisfies StreamCaptureResult;
	} catch (error) {
		return { ok: false, text: parts.join(""), error } satisfies StreamCaptureResult;
	}
}
