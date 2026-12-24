# CPU PROFILE — `analyze_self_gate`

Run ID: `20261224T204439Z` · Phase 5 (PROFILE CPU) of `profiling-software-performance`, **measurement only** (no production code changes, no optimization).
Host/toolchain: see `fingerprint.json` (Ryzen 9 7950X, Bun 1.5.1, warm cache, no kernel tuning). Git SHA: `af58aaebc417f811bcd6443ae8579ad76e7baab2`.

## Commands

Primary scenario (warmup run first, then profiled run):

```shell
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
bun --cpu-prof --cpu-prof-interval=100 --cpu-prof-dir=/tmp/opencode/perf/cpu --cpu-prof-md src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

Instrumented correlation (sentinel frames + spans, redirected via `STEPDOWN_PROFILE_DIR` so pass-3 artifacts are untouched):

```shell
STEPDOWN_PROFILE=1 STEPDOWN_PROFILE_DIR=/tmp/opencode/perf/cpu/inst \
  bun --cpu-prof --cpu-prof-interval=100 --cpu-prof-dir=/tmp/opencode/perf/cpu/inst --cpu-prof-md \
  --preload ./profiling/preload.ts src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

## Artifacts

| Path | What |
|---|---|
| `cpu_profile.md` | `--cpu-prof-md` Hot Functions (top 60) + Call Tree (top 100), header notes truncation |
| `cpu.cpuprofile` | Raw V8/Bun CPU profile from the primary scenario (1.2 MB, 1501 samples, 418.3 ms profiled) |
| `cpu_ranked.json` | timeDelta-weighted self/total rankings, category split, sentinel counts, stage windows, wall-time attribution |
| `CPU_PROFILE.md` | This ranked interpretation |

Percentages below are from `cpu_profile.md` (`--cpu-prof-md`, timeDelta-weighted); `cpu_ranked.json` independently recomputes the same ranking from `cpu.cpuprofile` and agrees within ~0.5 pp.

## Ranked CPU Locations

| Rank | Location | Self% (ms) | Total% (ms) | Category | Evidence |
|---:|---|---:|---:|---|---|
| 1 | `(anonymous)` `node_modules/typescript/lib/typescript.js:16` — TypeScript module-eval IIFE (`__export`/`__copyProps`, enum IIFEs) | **18.1%** (75.7) | **32.0%** (133.7) | CPU · startup/module import | `cpu_profile.md:20` (self 18.1%), `cpu_profile.md:87` (32.0% total on anonymous TS module frame), `cpu_profile.md` Function Details `(anonymous)` "Called by: `(anonymous)` (95)"; `cpu_ranked.json:baseline_profile.topSelf[0]` and `topTotal[2]` (`@typescript.js:16` 32.0%); `cpu_ranked.json:baseline_profile.selfByCategory` `typescript_module_init` 18.5%; `cpu_ranked.json:instrumented_profile.stageWindows[0].topSelf[0]` 48.8% in `startup_to_sink_init` |
| 2 | `keys` `[native code]` — `Object.keys`/`getOwnPropertyNames` from TS `__export`/`__copyProps` | **11.3%** (47.4) | **11.3%** (47.4) | CPU · native/startup module import | `cpu_profile.md:21`, `cpu_profile.md:105`, `cpu_profile.md` Function Details `keys` "Called by: `(anonymous)` (9)"; `cpu_ranked.json:baseline_profile.topSelf[1]`; stack `keys ← (anonymous)@typescript.js:16 ← (anonymous)@typescript.js:1 ← (root)` (9/11 samples) |
| 3 | `parseContent` → `createSourceFile` → `parseSourceFileWorker` → `parseList` (`src/services/file-service-common.ts:11`, `typescript.js:33155`, `34463`) | ~0.0% (0) | **24.4%** (102.2) / **24.4%** (102.0) / **20.6%** (86.1) / **38.2%** (159.7) | CPU · TypeScript AST parse | `cpu_profile.md:91` (`parseContent` 24.4%), `cpu_profile.md:92` (`createSourceFile` 24.4%), `cpu_profile.md:86` (`parseList` 38.2%), `cpu_profile.md` Call Tree `parseSourceFileWorker` 20.6%; `span_summary.json` `parse_content` 78987.5 µs / `pipeline.run` 114407.1 µs = 69%; `cpu_ranked.json:baseline_profile.topTotal` |
| 4 | `visitForFunctionExtraction` (`src/engine/graph/function-extraction.ts:48`, entry `:14`) | **1.9%** (8.3) at entry; 0.2% (1.0) at `:48` | **27.2%** (114.0) at `:48` | CPU · project analysis / function extraction | `cpu_profile.md:170` (1.9% self, 1.9% total), `cpu_profile.md:54` (0.2% self, 27.2% total), `cpu_profile.md:88`; `cpu_ranked.json:baseline_profile.topTotal` 34.5% aggregated over both nodes; `span_summary.json` `build_rule_context` 14154.3 µs, `rule.analyze:nested` 11925.5 µs |
| 5 | `anonymous` `[native code]` — `bindPrecompilation` (26/40) + Bun node/stream internals | **6.7%** (28.0) | **9.3%** (38.9) | CPU · native/runtime + ArkType compile | `cpu_profile.md:22`, `cpu_profile.md:110`, `cpu_profile.md` Function Details `anonymous` "Called by: `bindPrecompilation` (26)"; `cpu_ranked.json:baseline_profile.selfByCategory` `arktype_schema` 13.4% |
| 6 | `@ark/schema`, `@ark/util`, `arktype` (`BaseNode`, `write`, `Callable`, `parseNode`, `export`, `bindPrecompilation`) | **1.1%** (`BaseNode`, 4.7 ms) / **1.0%** (`write`, 4.1 ms) / **0.7%** (`Callable`, 2.9 ms) individually; **13.4%** combined by category | 15.1% (`export` @ `scope.js:321`), 6.0% (`bindPrecompilation`) | CPU · CLI schema compilation/import | `cpu_ranked.json:baseline_profile.topSelf` (`BaseNode` 1.1%, `write` 1.0%, `Callable` 0.8%), `cpu_ranked.json:baseline_profile.selfByCategory` `arktype_schema` = 13.4% (56010 µs); `cpu_profile.md:31` (`Callable` 0.7%), `cpu_profile.md:35` (`write` 0.5%), `cpu_profile.md` Call Tree `export` 15.1%, `bindPrecompilation` 6.0%; `cpu_ranked.json:instrumented_profile.stageWindows[1]` (`sink_init_to_resolve_files`) topSelf `BaseNode` 5.3%, `defineColorAlias` 2.9%, `write` 2.7% |
| 7 | `visitForNestedViolations` (`src/engine/rules/nested/violation-detector.ts:57`) | **0.1%** (688 µs) | **10.7%** (44.8) | CPU · project rule analysis | `cpu_profile.md:71`, `cpu_profile.md:108`; `span_summary.json` `rule.analyze:nested` 11925.5 µs (177 calls) |
| 8 | `visit` (`src/engine/graph/ast/call-graph.ts:159`) | **0.3%** (1.5) | **10.0%** (42.0) | CPU · project call graph | `cpu_profile.md:45`, `cpu_profile.md:109`; `span_summary.json` `build_rule_context` 14154.3 µs |

Category self-time split of the primary profile (`cpu_ranked.json:baseline_profile.selfByCategory`): `typescript_parser_ast` 30.3%, `bun_runtime_native` 27.6%, `typescript_module_init` 18.5%, `arktype_schema` 13.4%, `project_src` 6.9%, `other_node_modules` 3.2%.

## Where the non-pipeline wall time goes

Baseline p95 wall-time is **332.451 ms** (`BASELINE.md`), while `pipeline.run` is **114407.1 µs = 114.407 ms** (`span_summary.json`). So **218.044 ms (65.6% of wall) is outside `pipeline.run`**. This is not idle and not guesswork; three independent measurements agree:

1. **Wall-time arithmetic (pass 3 + baseline):** `perf.profile.jsonl` `perf.profile.run_complete.duration_sec = 0.219` measures from sink init (preload) to exit, leaving `332.451 − 219 ≈ 113.5 ms` **before sink init** (Bun VM startup + `bun:test`/`mock.module` preload imports). Inside those 219 ms, `trace_events.json` gives:
   - sink init → first `resolve_files`: `88721.651 µs` = **88.722 ms** (the "~89 ms startup gap" from pass 3)
   - `resolve_files`: `11463.447 µs` = **11.463 ms** (`span_summary.json` 11463.4 µs)
   - `resolve_files` end → `pipeline.run` start: `103027.904 − 88721.651 − 11463.447 = 2842.806 µs` ≈ **2.843 ms** (contract/config setup: `executeContractRun`, `filterScopedKeys`, `readBaselineFile` in `cpu_ranked.json` `gap_before_pipeline` window)
   - `pipeline.run`: `114.407 ms` (`trace_events.json` `ts=103027.904`, `dur=114407.101`)
   - `pipeline.run` end → exit: `219000 − (103027.904 + 114407.101)` ≈ **1.565 ms**
   - Sum: `113.5 + 88.7 + 11.5 + 2.8 + 114.4 + 1.6 ≈ 332.5 ms`, matching p95 332.451 ms.

2. **CPU-profile stage correlation (instrumented run):** aligning `_profile_span_parseContent` sentinel sample times (`cpu_ranked.json:instrumented_profile.traceToCpuOffsetUs = 145811 µs`) with `trace_events.json` `parse_content` timestamps places sink init at **145.81 ms** after CPU-profile start. Weighted CPU sample shares by stage (`cpu_ranked.json:instrumented_profile.stageWindows`):
   - `startup_to_sink_init` 0–145.81 ms: **36.4%** of CPU samples, 48.8% of that window is `(anonymous)@typescript.js:16` plus 31.5% `(anonymous)@typescript.js:167453` (TypeScript enum IIFEs) — TypeScript module initialization under `--preload`.
   - `sink_init_to_resolve_files` 145.81–240.80 ms: **23.7%** of CPU samples, led by native `anonymous` 9.9%, `Function` 6.6%, `BaseNode` 5.3%, `defineColorAlias` 2.9%, `write` 2.7% — CLI/Commander + ArkType schema compilation + Bun native module loading.
   - `resolve_files` 240.80–255.00 ms: **3.6%** (`glob` `index.min.js` `walkCB2`/`readdirCached`), matching 11.46 ms in `span_summary.json`.
   - `gap_before_pipeline` 255.00–258.42 ms: **0.9%** (contract/config setup).
   - `pipeline.run` 258.42–399.65 ms: **35.3%** of profiled CPU; within it, `_profile_span_parseContent` sentinel frames appear in **487/1435 samples** (33.9% total in `cpu_ranked.json:instrumented_profile.topTotal`), confirming parse dominates pipeline CPU.
   - `post_pipeline_profiled_tail` 399.65–400.46 ms: **0.2%**; result formatting (`buildQualityReport`, `formatAnalysisResult`) is mostly after the last CPU sample (~48 ms of wall outside the profiled range).

3. **Uninstrumented CPU profile (`cpu.cpuprofile`, `cpu_profile.md`):** 32.0% total on the TypeScript module IIFE (18.1% self) plus 11.3% `keys` and 11.3% enum IIFEs = startup module evaluation; 13.4% ArkType schema compile; together **~48–55% of total CPU is startup/import work before any file is resolved**, versus 24.5% `parseContent`/`createSourceFile` AST parse and ~6.9% project `src` self time.

**Conclusion:** the ~89 ms pass-3 gap is only the *post-preload* portion of a much larger startup/import phase. Total non-pipeline wall time (~218 ms) is dominated by Bun process startup + importing/evaluating `typescript.js` (module IIFE, `__export`/`__copyProps` `Object.keys`, enum IIFEs) and ArkType/CLI module initialization (~145 ms before sink init + ~89 ms sink init to `resolve_files`), with 11.46 ms `resolve_files` and 2.84 ms config/contract setup. The TypeScript AST parser itself is the dominant *pipeline* cost (24.5% of all CPU, 69% of `pipeline.run` wall), but less than half of total wall time.

## Hypothesis Ledger

| Hypothesis | Verdict | Evidence |
|---|---|---|
| `parse_content_exceeds_50pct_of_pipeline_run` (pass 3) | **supports** | `span_summary.json` 78987.5 / 114407.1 µs = 69%; `_profile_span_parseContent` in 487/1435 CPU samples (`cpu_ranked.json:instrumented_profile.sentinelFrameSampleCounts`); `cpu_profile.md:91` `parseContent` 24.4% total |
| "The ~89 ms startup gap is idle / I/O wait" | **rejects** | `cpu_ranked.json:instrumented_profile.stageWindows` attributes 36.4% + 23.7% of CPU samples to the two pre-`resolve_files` windows, led by TS module-eval IIFE and ArkType/native compile frames |
| "Project analysis rules dominate CPU" | **rejects** | `cpu_ranked.json:baseline_profile.selfByCategory` `project_src` = 6.9% self; `span_summary.json` `rule.analyze:stepdown` 1515.1 µs and `detect_circular_dependencies` 591.5 µs vs `parse_content` 78987.5 µs |
| "ArkType schema compilation is a nontrivial startup cost" | **supports** | `cpu_ranked.json:baseline_profile.selfByCategory` `arktype_schema` = 13.4%; `cpu_profile.md:31`, `:35`, `export` 15.1% total |
| "`resolve_files` is a major CPU hotspot" | **rejects** | 11.463 ms wall (`span_summary.json`), 3.6% of CPU samples in the `resolve_files` window (`cpu_ranked.json:instrumented_profile.stageWindows[2]`) |

## Verification & Notes

- Golden output for both primary and instrumented CPU-profiled commands: stdout sha256 `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980`, exit 0, empty stderr (`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`). Pass-3 `span_summary.json`, `trace_events.json`, `perf.profile.jsonl` were not overwritten (`STEPDOWN_PROFILE_DIR` redirected to `/tmp/opencode/perf/cpu/inst`).
- Bun 1.5.1 `--cpu-prof-interval=100` produced 1501 samples over 418.3 ms (mean timeDelta 278 µs, not strictly 100 µs); `--cpu-prof-md` and `cpu_ranked.json` both weight by `timeDeltas`. Two independent primary runs gave top self `(anonymous)` typescript.js 18.1% / 17.8% and `keys` 11.3% / 12.0%, so the ranking is repeatable.
- Sampled stacks are shallow (2–8 frames) and only 6 distinct `_profile_*` sentinel frames appear in stacks; therefore stage attribution combines sentinel alignment with `trace_events.json` windows rather than relying on sentinel coverage alone. Bun's `--cpu-prof-md` reports some anonymous TypeScript frames with source-resolved line numbers (e.g. `typescript.js:201038` at 32.0% total) that map to the module IIFE at `typescript.js:16` in the raw `.cpuprofile`.
