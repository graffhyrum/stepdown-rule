import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const PIN = "430022e57b26604c9ea329e3c05abd0f8b3e83ba";

const FILES = [
	["typescript.blood", "parser/typescript.blood"],
	["lexer.blood", "parser/lexer.blood"],
	["expr.blood", "parser/expr.blood"],
	["stmt.blood", "parser/stmt.blood"],
	["diagnostic.blood", "diagnostic.blood"]
];

const root = resolve(import.meta.dirname);
const scratch = mkdtempSync(join(tmpdir(), "stepdown-blood-upstream-"));

try {
	const tarball = join(scratch, "upstream.tar.gz");
	const url = `https://codeload.github.com/anomalyco/psychoscript/tar.gz/${PIN}`;
	const fetch = spawnSync("curl", ["-fsSL", url, "-o", tarball], { encoding: "utf8" });

	if (fetch.status !== 0) throw new Error(`fetch failed: ${fetch.stderr}`);

	const extract = spawnSync("tar", ["-xzf", tarball, "-C", scratch], { encoding: "utf8" });

	if (extract.status !== 0) throw new Error(`extract failed: ${extract.stderr}`);

	const dirs = readdirSync(scratch).filter((d) => d !== "upstream.tar.gz");

	if (dirs.length !== 1) throw new Error(`unexpected archive layout: ${dirs.join(", ")}`);

	const upstream = join(scratch, dirs[0], "blood", "psychoscript", "src");

	let drift = 0;

	for (const [file, upstreamRel] of FILES) {
		const ours = await Bun.file(join(root, "src", file)).text();

		const theirs = await Bun.file(join(upstream, upstreamRel)).text();

		if (ours === theirs) {
			console.log(`${file}: identical`);

			continue;
		}

		drift += 1;

		const a = join(scratch, `theirs-${file}`);
		const b = join(scratch, `ours-${file}`);

		writeFileSync(a, theirs);

		writeFileSync(b, ours);

		const diff = spawnSync(
			"diff",
			["-u", "--label", `upstream:${PIN}/${file}`, "--label", `local:${file}`, a, b],
			{ encoding: "utf8" }
		);

		console.log(diff.stdout);
	}

	console.log(`pinned=${PIN} patched_files=${drift}/${FILES.length}`);

	if (drift > 1) {
		throw new Error("unexpected drift beyond the one recorded local patch; review diff above");
	}
} finally {
	rmSync(scratch, { recursive: true, force: true });
}
