# Stepdown-rule bakeoff: TypeScript baseline vs oxlint JS plugin vs Blood native

Date: 2026-12-24. Baseline context: `20261224T204439Z` (`analyze_self_gate`, 177 files, p95 332.451 ms, RSS 189.29 MiB). Measurement-only; no production code changed.

## Scope

Two implementations of the tool's two violation rules (`stepdown`, `nested`) on the **same 23-file dirty corpus** (`fixtures/*.ts`, 29 baseline findings: 25 `stepdown`, 4 `nested`) and the **177-file clean self-gate** (0 baseline findings):

1. **Oxlint JS plugin** (`/tmp/opencode/bakeoff/plugin.mjs`, 189 LoC + 15 config lines, ESLint-compatible `Program:exit` visitors with module-scope callers, anonymous callback attribution, and circular-dependency pair filtering).
2. **Blood native** (`/tmp/opencode/bakeoff/blood-full/`, 389 LoC of our analyzer/CLI/shims): a **real AST port** built on `anomalyco/psychoscript`'s pure-Blood TS/JS frontend — `ts_strip` + `ps_parse_module` produce a flat `AstArena` with byte spans (`StmtNode.pos/end_pos`, `ExprNode.pos/end_pos`), which drives declaration/call-graph extraction, cycle filtering, and block-order nested checks. The vendored parser subset (`typescript.blood`, `lexer.blood`, `expr.blood`, `stmt.blood`, `diagnostic.blood`, 8,878 LoC) is upstream, not our code.
3. For contrast, an earlier **Blood line scanner** (`/tmp/opencode/bakeoff/blood-port/main.blood`, 282 LoC) that approximates `stepdown` without an AST parser.

Deliberately out of scope: fixer/topological reorder, circular-dependency warning output, config discovery, doctor, `--format agents`/`--report`, baseline carry, and exit-code contracts. Those stay in the TypeScript CLI.

## Parity gate (checked before timing)

Normalized `(file, line, ruleId)` findings, deduplicated; severity `error` everywhere.

| Engine | Dirty corpus (29 expected) | Self-gate 177 files (0 expected) |
|---|---|---|
| TypeScript baseline (`bun src/cli.ts analyze`) | 29 / 29 | 0 / 0 |
| Oxlint JS plugin (direct / `bun lint --no-script`) | **29 / 29, 0 extra** | **0 / 0, 0 false positives** |
| Blood full AST port (`ps.stepdown_findings`) | **29 / 29, 0 extra** | **0 / 0, 0 false positives** |
| Blood line scanner (`stepdown` only) | 25 / 25 stepdown, 0 extra | 305 false positives |

Parity bugs found and fixed during the tracer:
- Oxlint: anonymous callbacks (`test("...", () => …)`) initially produced 236 self-gate false positives; fixed by walking all ancestors for a known top-level function and using `<anonymous>` otherwise. Circular-dependency pair filtering also missed the closing edge of a 3-node cycle.
- Blood full AST port: byte-range containment used `<= end_pos` (a call immediately after a declaration was treated as inside it) and `Map.lookup(...).push(...)` on a view did not persist in the map; both fixed (`< end_pos`, `get_cloned` + `insert`).

## Performance (23-file corpus, both rules, 3 warmups + 20 runs, hyperfine `--shell=none`)

| Implementation | Mean | Median | p95 | Peak RSS (median of 3) | LoC (our code / upstream frontend) |
|---|---:|---:|---:|---:|---:|
| `bun src/cli.ts analyze` | 242.9 ms | 242.6 ms | 251.8 ms | 137.4 MiB | 613 rules + 1026 engine glue |
| Direct `oxlint` (Node-hosted JS plugin) | 189.3 ms | 206.9 ms | 306.0 ms | 205.3 MiB | 189 plugin + 15 config |
| `bun lint --no-script` (Bun-hosted JS plugin) | 54.1 ms | 53.6 ms | 60.7 ms | 53.8 MiB | 189 plugin + 15 config |
| **Blood full AST port (native)** | **3.3 ms** | **3.3 ms** | **3.8 ms** | **7.6 MiB** | **389** (351 analyzer + 16 CLI + 22 shims) / 8,878 vendored |
| Blood line scanner (stepdown only) | 2.8 ms | 2.8 ms | 3.4 ms | 7.6 MiB | 282 |

Ratios vs TypeScript baseline: Blood full AST port **73.5×** faster and **18.1×** less RSS; `bun lint --no-script` **4.5×** faster and **2.6×** less RSS; direct `oxlint` slower in mean/p95 than `bun lint` because Node-hosted JS plugin loading costs ~100–150 ms. The line scanner is only ~15% faster than the real AST port, so AST fidelity costs almost nothing at runtime.

These numbers are startup-dominated on 23 files (consistent with the `analyze_self_gate` profile: 65.6% of wall outside `pipeline.run`, ~241 ms fixed startup intercept). For the real throughput comparison, run the same harness on the 177-file self-gate.

## Remaining gaps in the Blood port

1. **2 / 177 self-gate files fail `ts_strip` + `ps_parse_module`** (`tests/cli-wiring.test.ts`, `tests/contract-runner-in-process.test.ts`). The analyzer currently returns no findings on parse failure — fail-open. A real port must fail closed or surface a diagnostic. Baseline reports 0 findings on those files, so parity holds here by luck, not by coverage.
2. **Stubbed upstream shims**: `big_from_str` and `big_to_str` return `.None` / `""` (BigInt literals unsupported), and `val_f64_to_str` is approximated with `std.text.show`.
3. **Only the parser subset was vendored**, not the `psychoscript` VM/compiler/GC. Adding upstream changes requires re-vendoring or a package dependency; `ps_parse_program`/`ps_parse_module` and `AstArena` are `priv` to the `psychoscript` package, so our analyzer must live inside that package namespace.
4. **Alternative frontend available locally**: `blood/pkg/tree_sitter` is a complete pure-Blood GLR runtime (ABI 14/15 `.bstb`, `Point` spans, JS parity verified against `libtree-sitter`), but no TypeScript `.bstb` grammar table ships with the distribution.
5. **Out of scope** (both ports): fixer, cycle warning output, config/doctor, output contracts, baseline carry.

## Recommendation

- **For a true full port with maximum performance, Blood wins decisively**: 73.5× faster, 18.1× less RSS, exact parity on both corpora, with 389 LoC of analyzer code. The cost is vendoring 8,878 LoC of upstream TS frontend and addressing the gap list above (fail-closed parse errors, BigInt shims, packaging).
- **For the smallest maintainable check that fits an existing lint step, oxlint wins on simplicity**: 189 LoC plugin, exact parity, 4.5× faster via `bun lint --no-script`, zero vendored frontend. Direct `oxlint` should not be used with a JS plugin on this host (Node startup dominates).
- Neither replaces the TypeScript CLI's fixer, circular-dependency reporting, config/doctor, or output contracts.

Reproducible harness and sources: `/tmp/opencode/bakeoff/` (`plugin.mjs`, `parity.ts`, `blood-full/src/stepdown_analyze.blood`, `blood-port/main.blood`, `run-*.sh`, `timing-full.json`, `REPORT.md`).
