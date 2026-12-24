# Hypothesis ledger — `20261224T204439Z`

Phase 6 (INTERPRET). Every candidate explanation considered for the `analyze_self_gate` p95 (332.451 ms, `BASELINE.md:10`) is written down with a `supports` / `rejects` verdict and concrete artifact evidence. All evidence is from this run-id, fingerprint `fingerprint.json` (Ryzen 9 7950X, ext4 NVMe, Bun 1.5.1, warm cache, no kernel tuning). See `hotspot_table.md`, `scaling_law.md`, and `scaling_law.json`.

## Candidate explanations

| # | Hypothesis (claim) | Verdict | Evidence (artifact path + line/key) |
|---:|---|---|---|
| H1 | **TS module-eval/startup dominance**: Bun VM startup + importing/evaluating `typescript.js` dominates wall time, before any project file is read | **supports (primary)** | `CPU_PROFILE.md:51-71` (218.044 ms / 65.6% of p95 outside `pipeline.run`; ~113.5 ms pre-sink-init + 88.7 ms sink-init→`resolve_files`); `cpu_profile.md:20-21` (`(anonymous)@typescript.js:16` 18.1% self, 32.0% total; `keys` 11.3% self); `cpu_ranked.json:baseline_profile.topSelf[0]`, `topSelf[1]`, `instrumented_profile.stageWindows[0]` (36.4% CPU, 48.8% TS IIFE + 31.5% enum IIFEs); `heap_summary.json:self_size_by_v8_node_type[0]` (`code` 57.52% of 26.3 MB heap); `scaling_law.md` affine fit intercept **240.985 ms** fixed cost, ~61% of N=177 p95. 4 orthogonal angles agree. |
| H2 | **ArkType schema compilation** is a real startup CPU/alloc contributor | **supports (secondary startup)** | `cpu_ranked.json:baseline_profile.selfByCategory` (`arktype_schema` 56,010 µs / 13.4%) and `instrumented_profile.stageWindows[1].topSelf` (`BaseNode` 5.3%, `write` 2.7%, `Callable` 2.6%); `cpu_profile.md:31,35,113,147`; `heap_summary.json:large_string_allocation_attribution` (82 generated `Allows`/`Apply` code strings = 2,632,244 B / 2.51 MiB / 9.51% heap, `heap_profile.md:61`). CPU sample + heap retention agree. |
| H3 | **TS AST parse allocation/CPU** (`parse_content` / `createSourceFile`) is the dominant *pipeline* cost | **supports (primary pipeline, not primary wall)** | `span_summary.json:10-17` (`parse_content` 78,987.5 µs = 69.04% of `pipeline.run` 114,407.1 µs); `cpu_ranked.json:baseline_profile.topTotal[4]` (102,444 µs / 24.5% CPU) and `instrumented_profile.sentinelFrameSampleCounts._profile_span_parseContent` 487/1435; `cpu_profile.md:86,91-92` (`parseList` 38.2% total, `parseContent` 24.4%); `cpu_ranked.json:baseline_profile.selfByCategory[0]` (`typescript_parser_ast` 30.3% self). `heap_profile.md:62` notes AST objects are largely transient at snapshot time (no large retained source strings, `heap_summary.json:project_source_files` 493,695 B). |
| H4 | **Nested-rule traversal** (`visitForNestedViolations` / `visitForFunctionExtraction`) is a primary p95 driver | **rejects as primary; supports as measurable secondary** | `span_summary.json:26-33` (`rule.analyze:nested` 11,925.5 µs = 3.59% of p95, 10.43% of `pipeline.run`) and `:18-25` (`build_rule_context` 14,154.3 µs); `cpu_profile.md:54,88` (`visitForFunctionExtraction` 27.2% total, 1.0 ms self), `:71,108` (`visitForNestedViolations` 10.7% total, 0.688 ms self); `cpu_ranked.json:baseline_profile.selfByCategory[4]` (`project_src` **6.9% self**). Total CPU and span share are real, but ~218 ms of startup wall dwarfs them; `CPU_PROFILE.md:79` rejects "rules dominate CPU". |
| H5 | **File discovery/read I/O** explains most of the p95 | **rejects as primary; supports as minor (5.18%)** | `span_summary.json:34-49` and `io.json:pass3_spans` (`resolve_files` 11,463.4 µs = 3.45% p95; `read_file` 5,752.3 µs = 1.73% p95; combined **17.2157 ms / 5.18%**); `io.json:file_read` (670,739 B at 116.6 MB/s); `cpu_ranked.json:instrumented_profile.stageWindows[2]` (3.6% CPU samples); `IO_PROFILE.md:56-68`. |
| H6 | **Disk / filesystem metadata wait** (disk bandwidth, small-file pathology, 0.67 MB reads) is the bottleneck | **rejects** | `io.json:disk_vs_cache.clean_time_v` (**0 major page faults, 0 FS inputs/outputs**, 42,998 minor faults, 265% CPU); `off_cpu.json:thread_state_sampling.D_uninterruptible_disk` (**0 in all 142 samples and all threads**); `IO_PROFILE.md:44-54,60-68`; metadata is minor (11.463 ms, `io.json:file_discovery`, `resolve_files`), not disk I/O wait. |
| H7 | **Double `detect_circular_dependencies` call** (354 calls for 177 files) is a meaningful hotspot | **rejects (duplication exists, impact negligible)** | `span_summary.json:58-65` (`count` 354, `cumulative_us` **591.5 µs** = 0.18% of p95, 0.52% of `pipeline.run`, p50 0.9 µs); `perf.profile.jsonl:9`; `trace_events.json` shows two events per file (e.g. `ts=110250.622`, `ts=110822.928`). Worth removing for cleanliness, but it cannot explain a 332 ms p95 or the ≤165 ms budget gap (`CPU_PROFILE.md:79`). |
| H8 | **GC / heap pressure** is a distinct primary bottleneck explaining the p95 | **rejects as primary; supports as indirect** | `heap_summary.json:summary` (26.3 MB / 174,107 objects) and `self_size_by_v8_node_type[0]` (`code` 15.92 MB / 57.52%), `top_types_by_retained_size[0]` (`Structure` 46.7 MB retained); `BASELINE.md:19` (peak RSS 189.29 MiB ≈ 163 MiB above JS heap, Bun native/JIT arenas); `io.json:disk_vs_cache.clean_time_v.minor_page_faults` 42,998 with **0 major faults**; `CPU_PROFILE.md:69-71` attributes the wall to startup module eval + AST parse CPU, not GC stalls; `heap_profile.md:74-81` rates retained heap "indirect / supporting". Sampler limitation: 0 allocation call-site stacks (`heap_summary.json:sampler_capabilities`), so allocation rate is unmeasured. |
| H9 | **Main-thread lock contention / off-CPU wait** explains the ~89 ms startup gap | **rejects** | `off_cpu.json:thread_state_sampling.main_thread_states` (**R 131/142 = 92.3%**, S 5, Z 6) and `D_uninterruptible_disk` 0; `off_cpu.json:event_loop_delay.summary` (p50 ~1.3 ms at 1 ms floor, p95 3.3–8.5 ms); `off_cpu.json:contention_syscalls` (17,520 futex calls / 97.48% of traced syscall time are **parked Bun worker threads**, ~20.6 sleeping on average, main thread enters `futex_do_wait` only 2× near teardown); `OFF_CPU.md:63-77`; `BASELINE.md:21` (261% CPU); `scaling_law.md` (sublinear, no superlinear lock-thrash signature). |
| H10 | **The ~89 ms post-preload gap** (`CPU_PROFILE.md:54`) is idle / I/O wait | **rejects** | `cpu_ranked.json:instrumented_profile.stageWindows[1]` (23.7% of CPU samples in `sink_init_to_resolve_files`, led by native `anonymous` 9.9%, `Function` 6.6%, `BaseNode` 5.3%, `write` 2.7%); `CPU_PROFILE.md:61-71` (stage correlation places 145.81 ms before sink init, dominated by TS module eval); `OFF_CPU.md:37-48` (no sustained event-loop block). |
| H11 | **Project analysis rules dominate CPU** | **rejects** | `cpu_ranked.json:baseline_profile.selfByCategory` (`project_src` 6.9% self vs `typescript_parser_ast` 30.3%, `bun_runtime_native` 27.6%, `typescript_module_init` 18.5%, `arktype_schema` 13.4%); `CPU_PROFILE.md:79`; `span_summary.json:50-65` (`rule.analyze:stepdown` 1,515.1 µs, `detect_circular_dependencies` 591.5 µs). |
| H12 | **`resolve_files` is a major CPU hotspot** | **rejects** | `span_summary.json:34-41` (11,463.4 µs = 3.45% of p95); `cpu_ranked.json:instrumented_profile.stageWindows[2]` (3.6% CPU samples, glob `walkCB2`/`readdirCached`); `CPU_PROFILE.md:81`; `IO_PROFILE.md:61`. |
| H13 | **Superlinear blow-up / lock thrash / allocation cliff as file count grows** | **rejects** | `scaling_law.md` and `scaling_law.json` (20 interleaved warm samples per N): p95 multiple vs N=1 is **1.000× / 1.120× / 1.419× / 1.551× / 1.777×** for N=1/10/50/100/177; amortized p95/file falls **221.181 → 2.220 ms**; affine fit `p95 ≈ 240.985 + 0.9287 × N` ms (R²=0.930); RSS 116.12→189.13 MiB with no cliff; CVs 3.58–7.81% (<10%). 177× input costs only 1.777× p95 → strongly sublinear. |
| H14 | **Startup file I/O volume (9.13 MB `typescript.js`) explains startup wall** | **rejects (CPU, not I/O)** | `io.json:file_read` (`largest_single_read_bytes` 9,127,832, `bytes_read_all_sources_and_deps` 22,000,071) combined with `io.json:disk_vs_cache.clean_time_v` (0 major faults, 0 FS inputs → page-cache hits) and `cpu_ranked.json:baseline_profile.selfByCategory` (`typescript_module_init` 18.5% + `typescript_parser_ast` 30.3% CPU); `IO_PROFILE.md:63`; `OFF_CPU.md:31-32`. |

## Triangulation Ledger (three orthogonal mechanisms per leading claim)

Mechanism rows follow `TRIANGULATION-RECIPE.md`: wall-clock/spans, statistical CPU sampling, heap snapshot, syscalls/procfs, scaling curve.

### H1 — TS module-eval/startup dominance

| Angle | Tool / artifact | Verdict | Evidence |
|---|---|---|---|
| A: wall arithmetic + spans | `BASELINE.md:10`, `span_summary.json:2`, `perf.profile.jsonl:11`, `CPU_PROFILE.md:51-59` | supports | 332.451 − 114.407 = 218.044 ms (65.6%) outside `pipeline.run`; `run_complete.duration_sec=0.219` from sink init → ~113.5 ms before sink init |
| B: CPU sampling | `cpu_profile.md:20-21`, `cpu_ranked.json:baseline_profile.topSelf[0..1]`, `stageWindows[0]` | supports | 18.1% self / 32.0% total TS module IIFE + 11.3% `keys`; stage 0 36.4% CPU samples, 48.8% TS IIFE |
| C: heap + scaling intercept | `heap_summary.json:self_size_by_v8_node_type[0]`, `scaling_law.md` fit | supports | 57.52% self `code` (15.92 MB); fixed intercept 240.985 ms independent of N |
| **Result** | **3/3 → KERNEL** | | primary optimization target: attack fixed startup/import cost |

### H3 — TS AST parse is the primary pipeline cost

| Angle | Tool / artifact | Verdict | Evidence |
|---|---|---|---|
| A: instrumented spans | `span_summary.json:10-17`, `perf.profile.jsonl:3` | supports | 78,987.5 µs / 177 calls = 69.04% of `pipeline.run` |
| B: CPU sampling + sentinels | `cpu_ranked.json:baseline_profile.topTotal[4]`, `sentinelFrameSampleCounts`, `cpu_profile.md:86,91` | supports | 102,444 µs / 24.5% total CPU; 487/1435 samples carry `_profile_span_parseContent`; `parseList` 38.2% total |
| C: heap composition | `heap_summary.json:project_source_files`, `correlation.parse_content`, `heap_profile.md:62` | supports (transient) | 493,695 B of 177 source files do not appear in large retained strings; churn is short-lived AST, not retained source |
| **Result** | **3/3 → KERNEL** | | second optimization target: per-file parse cost (~446 µs/file) |

### H9 — Lock contention / off-CPU wait

| Angle | Tool / artifact | Verdict | Evidence |
|---|---|---|---|
| A: procfs thread states | `off_cpu.json:thread_state_sampling` | rejects | main thread R 131/142 (92.3%), 0 D-state; sleeping threads are parked worker pool |
| B: event-loop delay | `off_cpu.json:event_loop_delay.summary` | rejects | p50 ~1.3 ms (1 ms floor), p95 3.3–8.5 ms |
| C: scaling curve | `scaling_law.md`, `scaling_law.json` | rejects | strongly sublinear (1.777× p95 for 177× files); no superlinear lock-thrash signature |
| **Result** | **3/3 → REJECT** | | do not optimize locks or waits |

## New candidates raised this round

- **Explicit-path argv overhead vs glob invocation**: `scaling_law.md` passes 177 explicit file paths, while `BASELINE.md` passes 7 globs. A 10+10 interleaved same-host check measured p50 354.4 ms (explicit) vs 327.9 ms (globs), ~26 ms of argv/explicit-path cost. Candidate for a dedicated micro-benchmark if explicit-path mode becomes a supported CLI contract (not a production-code issue in the self-gate glob path).
- **Host drift under long sequential measurement**: the discarded first scaling pass (`scaling_law.md` Notes) showed monotonic drift (N=177 CV 19.26%, p95 620.789 ms) when points were run back-to-back. Future baselines should interleave A/B runs (`STATISTICAL-RIGOR.md`) rather than measure one configuration to completion before the next.
- **Bun 1.5.1 `--heap-prof` has no allocation call-site stacks** (`heap_summary.json:sampler_capabilities`, `samples_count: 0`): the allocation *rate* split between TS module init, ArkType compile, and AST parse remains unmeasured. A stack-sampling heap profiler that records allocation call sites is needed to size this directly.
- **~80–93 ms synchronous event-loop stalls** seen in 2/4 event-loop runs (`off_cpu.json:event_loop_delay.runs[1]`, `[3]`): consistent with the 75.7 ms self TS module-eval IIFE or GC; not yet individually attributed.

## Hypotheses to revisit next round

- **H1 / H2 combined**: after any startup lever (e.g. lazy/deferred `typescript.js` or ArkType schema compilation), re-run CPU + scaling to see whether the ~241 ms fixed intercept drops and whether the rank order shifts (`METHODOLOGY.md` Iteration Protocol: bottlenecks shift).
- **H8 (GC/heap pressure)**: revisit if a stack-sampling allocator becomes available; current verdict is "indirect, not primary" based on retained composition only, not measured allocation rate.
- **H3 vs H4**: after reducing parse cost, `visitForFunctionExtraction` (27.2% total CPU) and `rule.analyze:nested` (11,925.5 µs) may become the top pipeline rows; re-rank with fresh spans and CPU profile.
- **H13 (scaling)**: re-run the 5-point interleaved axis after any optimization to confirm the fixed intercept and per-file slope both fall; discard and re-measure if any point's CV exceeds 10%.
