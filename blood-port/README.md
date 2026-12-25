# Experimental Blood stepdown AST port

A pure-Blood detection core for the `stepdown` and `nested` rules. This is **not** a swap for the
published CLI, fixer, or library contract. It is a fast detection core to hillclimb behind the
existing TypeScript implementation; see [ROADMAP.md](ROADMAP.md) for the missing pieces.

## Layout

| Path | LoC | Origin |
|---|---:|---|
| `src/main.blood`, `src/stepdown_analyze.blood`, `src/shims.blood` | 389 | Ours: CLI entry, AST-based rule logic, parser shims |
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
bun blood-port/parity.mjs   # both corpora + fail-closed parse check
```

`parity.mjs` derives its corpora directly from the checkout: 23 `fixtures/*.ts` files and all 177
`.ts` files under `src`, `quality-gate`, `git-hooks`, `mutation-testing`, `distribution`, `tests`,
and `test-support`. It compares normalized `(file, line, ruleId)` findings from
`bun src/cli.ts analyze --format json` against `blood-port/ps`, asserting 0 missing, 0 extra, and
0 parse errors on both corpora, then asserts exit 1 with a `parse_error` line on malformed TS.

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
| Implementation size | 389 LoC analyzer/CLI/shims + 8,878 LoC vendored frontend |

Long tables, measurement context, and comparison against the oxlint JS plugin are in
[docs/bakeoffs/stepdown-oxlint-blood-tracer.md](../docs/bakeoffs/stepdown-oxlint-blood-tracer.md).
