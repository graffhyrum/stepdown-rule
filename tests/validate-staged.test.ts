import { describe, expect, it } from "bun:test";
import { stagedWithUnstagedEdits } from "../quality-gate/validate-staged";

describe("stagedWithUnstagedEdits", () => {
	it("lists a staged path that also has unstaged edits", () => {
		expect(stagedWithUnstagedEdits("MM src/a.ts\nAM src/b.ts\n")).toEqual(["src/a.ts", "src/b.ts"]);
		expect(stagedWithUnstagedEdits("MD src/gone.ts\n")).toEqual(["src/gone.ts"]);
		expect(stagedWithUnstagedEdits("RM old.ts -> new.ts\n")).toEqual(["new.ts"]);
		expect(stagedWithUnstagedEdits('RM "src/old name.ts" -> "src/new name.ts"\n')).toEqual([
			"src/new name.ts",
		]);
	});

	it("ignores staged-only, unstaged-only, untracked, and blank rows", () => {
		const porcelain = ["M  src/a.ts", " M src/b.ts", "?? src/c.ts", "D  src/d.ts", "R  old.ts -> new.ts", ""].join(
			"\n",
		);
		expect(stagedWithUnstagedEdits(porcelain)).toEqual([]);
		expect(stagedWithUnstagedEdits("")).toEqual([]);
	});
});