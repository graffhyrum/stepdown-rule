export function readOwned_src_engine_types<T extends object, K extends keyof T>(value: T, key: K) {
	return value[key];
}
