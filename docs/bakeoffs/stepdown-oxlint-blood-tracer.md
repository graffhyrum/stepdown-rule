# Stepdown-rule tracer bakeoff: oxlint JS plugin vs Blood native

Date: 2026-12-24. Run ID: `20261224T204439Z` baseline context. Measurement-only; no production code changed.

## Scope

Two bounded tracer bullets on the **same 23-file dirty corpus** (`fixtures/*.ts`, 29 baseline findings: 25 `stepdown`, 4 `nested`) and the **177-file clean self-gate** (0 baseline findings):

1. **Oxlint JS plugin** (`/tmp/opencode/bakeoff/plugin.mjs`, 189 LoC, ESLint-compatible `Program:exit` visitors implementing both rules, including module-scope callers, anonymous callback attribution, and circular-dependency pair filtering).
2. **Blood native line scanner** (`/tmp/opencode/bakeoff/blood-port/main.blood`, 282 LoC, `stepdown` only; `blood 0.0.22` via `blood build`).

Deliberately out of scope: fixer/topological reorder, circular-dependency warnings, config discovery, doctor, `--format agents`/`--report`, baseline carry, and exit-code contracts. Those stay in the TypeScript CLI.

## Parity gate (checked before timing)

Normalized `(file, line, ruleId)` findings, deduplicated; severity `error` everywhere.

| Engine | Dirty corpus (29 expected) | Self-gate 177 files (0 expected) |
|---|---|---|
| TypeScript baseline (`bun src/cli.ts analyze`) | 29 / 29 | 0 / 0 |
| Oxlint JS plugin (`bun lint --no-script` / direct oxlint) | **29 / 29, 0 missing, 0 extra** | **0 / 0, 0 false positives** |
| Blood native line scanner (`stepdown` only) | **25 / 25 stepdown, 0 missing, 0 extra** (4 `nested` unimplemented) | **305 false positives** |

Two parity bugs were found and fixed during the tracer:
- Oxlint: anonymous callbacks (`test("...", () => ...)`) initially produced 236 false positives at self-gate scale because calls were attributed to `<module>`; fixed by walking all ancestors for a known top-level function and using `<anonymous>` when any function-like ancestor exists.
- Oxlint: circular-dependency pair filtering missed the closing edge of a cycle (`functionC → functionA`) in `fixtures/test-circular.ts`; fixed by wrapping the stack index.

Blood's false positives come from brace-depth tracking on TypeScript constructs (object destructuring, multi-line declarations, arrow callbacks, class methods) and the absence of a TS AST parser primitive in Blood 0.0.22 (`blood map --outline --json` is alphabetical and omits declaration spans; `pkg/tree_sitter` ships no compiled Blood grammar). Parity on the 23 hand-written fixtures was reached via a line scanner, but it does **not** generalize to the real 177-file tree.

## Performance (23-file corpus, stepdown-only, 3 warmups + 20 runs, hyperfine `--shell=none`)

| Implementation | Mean | Median | p95 | Peak RSS (median of 3) | LoC (rules / glue) |
|---|---:|---:|---:|---:|---:|
| `bun src/cli.ts analyze --rules stepdown` | 233.5 ms | 236.0 ms | 246.9 ms | 134.7 MiB | 613 rules + 1026 engine glue |
| Direct `oxlint` (JS plugin, Node host) | 131.5 ms | 126.4 ms | 209.4 ms | 205.9 MiB | 189 plugin + 15 config |
| `bun lint --no-script` (JS plugin, Bun host) | **41.6 ms** | **41.3 ms** | **44.4 ms** | 50.6 MiB | 189 plugin + 15 config |
| Blood native `stepdown_blood` | **2.9 ms** | **2.9 ms** | **3.4 ms** | 7.6 MiB | 282 (stepdown only) |

Ratios vs baseline: `bun lint --no-script` **5.6×** faster and **2.7×** less RSS; direct oxlint **1.8×** faster but **1.5×** more RSS (Node-hosted JS plugin startup); Blood **80×** faster and **17.7×** less RSS, but at the cost of AST fidelity above.

Important caveat: this 23-file corpus measures *startup-dominated* cost, as did the `analyze_self_gate` profile (65.6% of wall outside `pipeline.run`, ~241 ms fixed intercept). At 177 files, the per-file AST work grows; the oxlint plugin's Rust-side traversal is where the structural advantage lies, while JS-plugin loading still dominates direct `oxlint`.

Memory: all runs were sequential with no heap/CPU profilers; host memory pressure `avg60` stayed ≤ 0.02% and available RAM 26 GiB throughout.

## Recommendation

- **Viable light-touch port: oxlint JS plugin invoked through `bun lint --no-script`.** 189 LoC for both rules vs 613 rule LoC + 1026 glue, exact parity on dirty and clean corpora, 5.6× faster and 2.7× less RSS on the tracer workload. It fits under the existing Bun lint step (as `rule-validator` did) but does not replace the CLI's fixer, cycle reporting, config/doctor, or output contracts. Direct `oxlint` is not the win here because JS plugin hosting costs ~100 ms of Node startup.
- **Blood is not a faithful port with 0.0.22.** 80× speed and 7.6 MiB RSS are real, but only for a fail-closed line scanner that false-positives on real TypeScript. It is a candidate for a *prefilter* or for a future port once Blood has a source-ordered TS declaration/call-graph primitive.

Reproducible harness and sources: `/tmp/opencode/bakeoff/` (`plugin.mjs`, `parity.ts`, `parity-blood.ts`, `run-*.sh`, `timing.json`, `blood-port/main.blood`, `REPORT.md`).
