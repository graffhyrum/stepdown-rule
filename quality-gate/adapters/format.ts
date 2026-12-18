export function formatDuration(ms: number) {
	const clamped = Number.isFinite(ms) && ms > 0 ? ms : 0;
	const roundedMs = Math.round(clamped);

	if (roundedMs < 1000) return `${roundedMs}ms`;

	if (clamped < 60_000) return `${(clamped / 1000).toFixed(2)}s`;

	const totalSeconds = Math.floor(clamped / 1000);

	return `${Math.floor(totalSeconds / 60)}m ${String(totalSeconds % 60).padStart(2, "0")}s`;
}

export function nsToMs(ns: number) {
	return ns <= 0 ? 0 : ns / 1_000_000;
}

export function clampText(text: string, maxWidth: number) {
	if (text.length <= maxWidth) return text;

	return maxWidth <= 3 ? text.slice(0, maxWidth) : `${text.slice(0, maxWidth - 3)}...`;
}

export function notRunText(count: number, status: "cancelled" | "skipped") {
	return `${count} check${count === 1 ? "" : "s"} ${status}`;
}

export function defaultNowNs() {
	return Bun.nanoseconds();
}
