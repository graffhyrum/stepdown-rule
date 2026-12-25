# Experimental Blood stepdown AST port

A pure-Blood implementation of the `stepdown-rule` CLI surface: `analyze`, `fix`, `--report json`,
baselines (`--seed`, `--update-baseline`, `--renames-from`), and `doctor`, with 91 differential
parity checks against the published TypeScript CLI. It is **not** yet a drop-in swap for the
published npm package's library exports, native distribution, or exotic printer/minimatch edges;
see [ROADMAP.md](ROADMAP.md) for the remaining hillclimb items.

## Layout

| Path | LoC | Origin |
|---|---:|---|
| `src/*.blood` (excluding vendored frontend) | ~4,200 | Ours: CLI dispatch, analyze/fix/report/doctor, AST rule logic and repair, parser shims |
| `src/typescript.blood`, `src/lexer.blood`, `src/expr.blood`, `src/stmt.blood`, `src/diagnostic.blood` | 8,878 | Vendored patched subset of `anomalyco/psychoscript` (MIT) |

The frontend is `ts_strip` + `ps_parse_module`, producing an `AstArena` with byte spans
(`StmtNode.pos/end_pos`, `ExprNode.pos/end_pos`). Declaration/call-graph extraction, circular-pair
filtering, and block-order nested checks run on those spans. `stepdown_analyze.blood` lives in the
`ps` package so it can reach package-private `AstArena` without forking the public API.

### Upstream provenance and local patches

Vendored from `anomalyco/psychoscript` (MIT). Local patches to the vendored frontend:

- **Constructor parameter-property erasure** in `ts_strip_params`: strips modifiers on parameters
  such as `constructor(readonly code?: number)` while preserving byte/line/column offsets. Fixed
  2/177 self-gate parse failures; 177/177 files now parse with 0 parse errors.
- **Fail-closed parse errors**: `ps.stepdown_findings` emits `path:0:parse_error:<message>` on
  strip/parse failure and `main` returns exit 1, so a parse failure cannot look like a clean file.
- **BigInt shims** in `src/shims.blood`: `big_from_str` and `big_to_str` validate sign, radix
  (`0x`/`0o`/`0b`), and digits and convert to exact decimal text, replacing upstream `.None` / `""`.

`val_f64_to_str` is still approximated by `std.text.show` (used only for numeric computed property
keys; does not affect stepdown/nested positions). See ROADMAP.md for exact ECMA-262 formatting and
upstream sync strategy.

## Build and verify

Requires the Blood toolchain (`blood` 0.0.22 in PATH; toolchains live under `~/.blood/toolchains/`).
Run from the repo root:

```sh
cd blood-port
blood check                 # ok: check
blood build                 # ok: built ps.main -> ps
cd ..
bun blood-port/detect.mjs         # detection parity + fail-closed parse check (29/29, 0/0)
bun blood-port/cli-parity.mjs     # analyze CLI differential parity (22/22)
bun blood-port/fix-parity.mjs     # fixer differential parity (25/25)
bun blood-port/support-parity.mjs # baselines, --report json, doctor parity (15/15)
bun blood-port/bin-parity.mjs     # native launcher parity (9/9)
bun blood-port/edge-parity.mjs    # help, version, errors, numeric keys, nested edges (20/20)
bun blood-port/doctor-parity.mjs  # doctor maintenance modes (12/12)
bun blood-port/printer-parity.mjs # generated 50-file printer corpus (50/50)
bun blood-port/glob-parity.mjs    # minimatch ignore globs (11/11)
```

The nine harnesses run both `bun src/cli.ts` and `blood-port/ps` against identical inputs and
assert normalized stdout, stderr, exit codes, fixed bytes, and baseline/doctor artifacts.
`detect.mjs` derives its corpora from the checkout: 23 `fixtures/*.ts` files and all 178 `.ts`
files under the seven self-gate directories; it also asserts exit 1 with a `parse_error` line on
malformed TS.

For throughput measurement (hyperfine, 3 warmups + 20 runs, RSS median of 3 on an identical copied
file tree), follow the harness in `/tmp/opencode/bakeoff/run-*.sh` and `timing-177.json`; the full
bakeoff tables live in [docs/bakeoffs/stepdown-oxlint-blood-tracer.md](../docs/bakeoffs/stepdown-oxlint-blood-tracer.md).

## Measured evidence

| Check | Result |
|---|---|
| Dirty corpus parity (23 fixtures, 29 findings) | 29 / 29, 0 extra |
| Self-gate parity (177 files, 0 findings) | 0 / 0, 0 false positives |
| Parse coverage | 177 / 177, 0 parse errors |
| Parse error handling | fail-closed, exit 1 |
| 177-file median / peak RSS | 18.6 ms / 7.5 MiB |
| vs TypeScript baseline on 177 files | 17.6x faster, 26.8x less RSS |
| Differential parity checks | 193 / 193 across 9 harnesses |
| Implementation size | ~4,300 LoC ours + 8,878 LoC vendored frontend |
| Upstream pin & native launcher | `UPSTREAM.md`, `sync-upstream.mjs`, `install-native.mjs`, `DISTRIBUTION.md` |

Long tables, measurement context, and comparison against the oxlint JS plugin are in
[docs/bakeoffs/stepdown-oxlint-blood-tracer.md](../docs/bakeoffs/stepdown-oxlint-blood-tracer.md).
