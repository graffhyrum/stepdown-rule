export function nsToMs(ns: number) {
	return ns <= 0 ? 0 : ns / 1_000_000;
}
