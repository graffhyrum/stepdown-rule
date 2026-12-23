import { statSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import packageJson from "../package.json";

describe("quality gate wiring", () => {
	it("installs the stop hook, prepare script, and file-selector", async () => {
		const hooks = await Bun.file(".cursor/hooks.json").json();
		expect(hooks.hooks.stop[0].command).toBe("bun run vet --quiet");
		expect(packageJson.scripts.prepare).toBe("bun git-hooks/setup.ts");
		expect(packageJson.devDependencies["@graffhyrum/file-selector"]).toBeDefined();
		const ignore = await Bun.file(".gitignore").text();
		expect(ignore).toContain(".vet-metrics.jsonl");
		expect(await Bun.file(".github/workflows/ci.yml").exists()).toBe(false);
	});

	it("invokes the bun hook scripts and publishes from a clean-room workflow", async () => {
		const preCommit = await Bun.file(".githooks/pre-commit").text();
		const prePush = await Bun.file(".githooks/pre-push").text();
		const preMerge = await Bun.file(".githooks/pre-merge-commit").text();
		expect(preCommit).toContain("git-hooks/pre-commit.ts");
		expect(prePush).toContain('git-hooks/pre-push.ts", "pre-push"');
		expect(preMerge).toContain('git-hooks/pre-push.ts", "pre-merge-commit"');
		expect(statSync(".githooks/pre-commit").mode & 0o111).not.toBe(0);
		expect(statSync(".githooks/pre-push").mode & 0o111).not.toBe(0);
		expect(statSync(".githooks/pre-merge-commit").mode & 0o111).not.toBe(0);
		const publish = await Bun.file(".github/workflows/publish.yml").text();
		expect(publish).toContain("id-token: write");
		expect(publish).toContain("contents: write");
		expect(publish).toContain("actions/checkout@v6");
		expect(publish).toContain("persist-credentials: false");
		expect(publish).toContain("oven-sh/setup-bun@v2");
		expect(publish).toContain("bun-version: canary");
		expect(publish).toContain("actions/setup-node@v6");
		expect(publish).toContain('node-version: "26"');
		expect(publish).toContain("package-manager-cache: false");
		expect(publish).toContain("bun install --frozen-lockfile && bun run vet");
		expect(publish).toContain("npm publish --provenance --access public");
		expect(publish).toContain('gh release create "${GITHUB_REF_NAME}" --generate-notes');
		expect(publish).toContain("GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}");
	});
});
