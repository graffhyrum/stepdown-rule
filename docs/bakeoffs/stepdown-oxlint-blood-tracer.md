# Stepdown-rule bakeoff: TypeScript baseline vs oxlint JS plugin vs Blood native

Date: 2026-12-24. Baseline context: `20261224T204439Z` (`analyze_self_gate`, 177 files, p95 332.451 ms, RSS 189.29 MiB). Measurement-only; no production code changed.

## Scope

Two implementations of the tool's two violation rules (`stepdown`, `nested`) on the **same 23-file dirty corpus** (`fixtures/*.ts`, 29 baseline findings: 25 `stepdown`, 4 `nested`) and the **177-file clean self-gate** (0 baseline findings):

1. **Oxlint JS plugin** (`/tmp/opencode/bakeoff/plugin.mjs`, 189 LoC + 15 config lines, ESLint-compatible `Program:exit` visitors with module-scope callers, anonymous callback attribution, and circular-dependency pair filtering).
2. **Blood native** (`/tmp/opencode/bakeoff/blood-full/`, 389 LoC of our analyzer/CLI/shims): a **real AST port** built on `anomalyco/psychoscript`'s pure-Blood TS/JS frontend — `ts_strip` + `ps_parse_module` produce a flat `AstArena` with byte spans (`StmtNode.pos/end_pos`, `ExprNode.pos/end_pos`), which drives declaration/call-graph extraction, cycle filtering, and block-order nested checks. The vendored parser subset (`typescript.blood`, `lexer.blood`, `expr.blood`, `stmt.blood`, `diagnostic.blood`, 8,878 LoC) is upstream code plus our local patches listed below.
3. For contrast, an earlier **Blood line scanner** (`/tmp/opencode/bakeoff/blood-port/main.blood`, 282 LoC) that approximates `stepdown` without an AST parser.

Deliberately out of scope: fixer/topological reorder, circular-dependency warning output, config discovery, doctor, `--format agents`/`--report`, baseline carry, and exit-code contracts. Those stay in the TypeScript CLI.

## Gaps filled locally

- **Parameter properties (2/177 parse failures)**: vendored `typescript.blood` rejected `constructor(readonly code?: number)`. Patched `ts_strip_params` to erase constructor parameter-property modifiers while preserving byte/line/column offsets. Result: **177/177 self-gate files parse**, 0 parse errors.
- **Fail-closed parse errors**: `ps.stepdown_findings` now emits `path:0:parse_error:<message>` on strip/parse failure, and `main` returns exit status 1. Parse failure can no longer masquerade as a clean file.
- **BigInt shims**: `big_from_str` and `big_to_str` now validate sign, radix (`0x`/`0o`/`0b`), and digits and convert to exact decimal text, instead of returning `.None` / `""`. `val_f64_to_str` remains approximated by `std.text.show` (only used for numeric computed property keys; does not affect stepdown/nested positions).
- **Package-private `AstArena`**: resolved idiomatically, not by splitting packages. Blood makes `priv` top-level items visible to sibling files in the same package, so `stepdown_analyze.blood` lives in the `ps` package alongside the vendored frontend. No public API fork required.
- **Oxlint latent crash**: `edges.get(caller).add(...)` crashed on `<anonymous>` callers during the 177-file run; guarded with `edges.has(caller)`.

## Parity gate (checked before timing)

Normalized `(file, line, ruleId)` findings, deduplicated; severity `error` everywhere.

| Engine | Dirty corpus (29 expected) | Self-gate 177 files (0 expected) |
|---|---|---|
| TypeScript baseline (`bun src/cli.ts analyze`) | 29 / 29 | 0 / 0 |
| Oxlint JS plugin (direct / `bun lint --no-script`) | **29 / 29, 0 extra** | **0 / 0, 0 false positives** |
| Blood full AST port (`ps.stepdown_findings`) | **29 / 29, 0 extra** | **0 / 0, 0 false positives** |
| Blood line scanner (`stepdown` only) | 25 / 25 stepdown, 0 extra | 305 false positives |

Parity bugs found and fixed during the tracer:
- Oxlint: anonymous callbacks initially produced 236 self-gate false positives; fixed by walking all ancestors for a known top-level function and using `<anonymous>` otherwise. Circular-dependency pair filtering also missed the closing edge of a 3-node cycle.
- Blood full AST port: byte-range containment used `<= end_pos` (a call immediately after a declaration was treated as inside it) and `Map.lookup(...).push(...)` on a view did not persist in the map; both fixed (`< end_pos`, `get_cloned` + `insert`).

## Performance — 23-file corpus (startup-dominated), both rules

3 warmups + 20 runs, hyperfine `--shell=none`; RSS median of 3.

| Implementation | Median | p95 | Peak RSS | Our LoC |
|---|---:|---:|---:|---:|
| `bun src/cli.ts analyze` | 242.6 ms | 251.8 ms | 137.4 MiB | 613 rules + 1026 engine glue |
| Direct `oxlint` (Node-hosted JS plugin) | 206.9 ms | 306.0 ms | 205.3 MiB | 189 + 15 config |
| `bun lint --no-script` (Bun-hosted JS plugin) | 53.6 ms | 60.7 ms | 53.8 MiB | 189 + 15 config |
| **Blood full AST port (native)** | **3.3 ms** | **3.8 ms** | **7.6 MiB** | 389 |
| Blood line scanner (stepdown only) | 2.8 ms | 3.4 ms | 7.6 MiB | 282 |

## Performance — 177-file self-gate (true throughput A/B), both rules

3 warmups + 20 runs, identical copied file tree (`corpus177/`), exact parity on all four engines; RSS median of 3.

| Implementation | Mean | Median | p95 | Peak RSS | Speedup vs baseline |
|---|---:|---:|---:|---:|---:|
| `bun src/cli.ts analyze` | 332.3 ms | 333.6 ms | 350.0 ms | 201.3 MiB | 1.0× |
| Direct `oxlint` (Node-hosted JS plugin) | 269.3 ms | 269.0 ms | 300.5 ms | 312.6 MiB | 1.24× |
| `bun lint --no-script` (Bun-hosted JS plugin) | 46.7 ms | 46.9 ms | 50.8 ms | 46.0 MiB | **7.1×** |
| **Blood full AST port (native)** | **18.9 ms** | **18.6 ms** | **22.0 ms** | **7.5 MiB** | **17.6×** |

The 73.5× ratio on 23 files was startup-dominated. At realistic 177-file scale the ratio settles at 17.6× faster and 26.8× less RSS, while the AST port still costs only ~0.5 ms more than the naive line scanner on 23 files. Direct `oxlint` is not competitive with a JS plugin on this host because Node plugin hosting adds ~100–150 ms startup and ~110 MiB RSS over bare `bun lint`.

## Remaining out-of-scope work

Fixer/topological reorder, circular-dependency warning output, config discovery, doctor, `--format agents`/`--report`, baseline carry, and `val_f64_to_str` exact ECMA-262 number formatting. `blood/pkg/tree_sitter` remains a viable alternative frontend if a TypeScript `.bstb` v2 grammar table is generated; it was not needed once the psychoScript parser patched cleanly.

## Recommendation

- **Blood wins the full port**: exact parity on both corpora, 177/177 parse, 17.6× faster and 26.8× less RSS on the real workload, with 389 LoC of analyzer code plus 8,878 LoC vendored frontend. Locally filled gaps remove the former blockers.
- **Oxlint via `bun lint --no-script` wins on simplicity**: 204 LoC total, exact parity, 7.1× faster, zero vendored frontend.
- Neither replaces the TypeScript CLI's fixer, circular-dependency reporting, config/doctor, or output contracts.

Reproducible harness and sources: `/tmp/opencode/bakeoff/` (`plugin.mjs`, `parity.ts`, `blood-full/src/stepdown_analyze.blood`, `blood-port/main.blood`, `run-*.sh`, `timing-177.json`, `REPORT.md`).
