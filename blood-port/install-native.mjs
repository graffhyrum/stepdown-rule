import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const portDir = resolve(import.meta.dirname);
const targetArg = process.argv.indexOf("--target");
const target = resolve(targetArg >= 0 ? process.argv[targetArg + 1] : join(portDir, "bin"));

const blood = process.env.BLOOD_BIN ?? "/home/graff/.blood/bin/blood";

const check = spawnSync(blood, ["check"], { cwd: portDir, encoding: "utf8" });

if (check.status !== 0) throw new Error(`blood check failed: ${check.stdout}${check.stderr}`);

const build = spawnSync(blood, ["build"], { cwd: portDir, encoding: "utf8" });

if (build.status !== 0) throw new Error(`blood build failed: ${build.stdout}${build.stderr}`);

const binary = join(portDir, "ps");

mkdirSync(dirname(target), { recursive: true });

writeFileSync(target, `#!/bin/sh\nexec "${binary}" "$@"\n`);

chmodSync(target, 0o755);

console.log(`installed ${target} -> ${binary}`);
