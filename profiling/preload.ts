if (process.env.STEPDOWN_PROFILE === "1" && !import.meta.main) {
	throw new Error("Profiling now runs as `bun profiling/runner.ts`, not as a preload.");
}

export {};
