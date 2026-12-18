import { rmSync } from "node:fs";

try {
	rmSync("tsconfig.types.tsbuildinfo");
} catch {
	// WARNING: tsbuildinfo may be absent on a clean build, so an empty catch is intentional.
}
