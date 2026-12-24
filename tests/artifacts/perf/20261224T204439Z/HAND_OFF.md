# Hand-off — `20261224T204439Z` — `analyze_self_gate`

Phase 7 (HAND OFF + AUDIT) of `profiling-software-performance`. This document is the hand-off to `extreme-software-optimization`. **No optimization performed**: all changes in this run are profiling-only artifacts under `tests/artifacts/perf/` plus profiling-only instrumentation under `profiling/` (gated on `STEPDOWN_PROFILE=1`, outside the seven self-gate globs and outside `package.json` `"files"`). Zero production code changes.

## Skill hand-off summary (verbatim block from `references/ARTIFACTS.md`)

```
Profile complete: analyze_self_gate — run-id 20261224T204439Z
Baseline: 332.451 ms — budget ≤165 ms — gap 2.02×
Top 3 hotspots (rank, location, category):
  1. Non-pipeline startup/import: Bun VM + `node_modules/typescript/lib/typescript.js:16` module-eval IIFE (incl. `keys` native `__export`/`__copyProps`), CLI/Commander load — 218.044 ms (65.6%) outside `pipeline.run`; TS module-eval IIFE 75.7 ms / 18.1% self, 133.7 ms / 32.0% total; `keys` 47.4 ms / 11.3% self — CPU · startup/module init
  2. `parseContent` → `createSourceFile` → `parseSourceFileWorker` → `parseList` (`src/services/file-service-common.ts:11`, `typescript.js:33155`, `:34463`) — 78,987.5 µs (69.0% of `pipeline.run`), 102,444 µs / 24.5% of profiled CPU (`parseList` 38.2% total) — CPU + alloc (transient AST churn)
  3. ArkType CLI schema compilation (`@ark/schema` `export`/`BaseNode`/`write`/`bindPrecompilation`, `@ark/util` `Callable`) — 56,010 µs / 13.4% self CPU; 82 generated code strings = 2,632,244 B (2.51 MiB, 9.5% of heap) — CPU + alloc · startup schema compile
Supported hypothesis: H1 TS module-eval/startup dominance (Bun VM startup + evaluating typescript.js dominates wall time before any project file is read; 4 orthogonal angles agree, fixed intercept 240.985 ms); H2 ArkType schema compilation as secondary startup contributor; H3 TS AST parse as primary pipeline cost (not primary wall)
Rejected hypotheses: H4 nested-rule dominance as primary (secondary measurable), H5 file discovery/read I/O as primary (minor 5.18%), H6 disk/filesystem metadata wait, H7 duplicate `detect_circular_dependencies` as meaningful hotspot (591.5 µs / 0.18%), H8 GC/heap pressure as distinct primary (indirect only), H9 main-thread lock/off-CPU contention, H10 idle/I/O post-preload gap, H11 project analysis rules dominate CPU, H12 `resolve_files` as major CPU hotspot, H13 superlinear blow-up / lock thrash / allocation cliff, H14 startup file I/O volume (`typescript.js` 9.13 MB) as cause of startup wall
Ready for extreme-software-optimization to score (Impact × Confidence / Effort ≥ 2.0).
Artifacts: tests/artifacts/perf/20261224T204439Z/
```

## Evidence anchors for the summary

| Field | Primary artifacts |
|---|---|
| Scenario + golden | `DEFINE.md:7-15`, `golden_checksums.txt`, `golden.out` |
| Baseline p95 / RSS / budget | `BASELINE.md:10,19,63-65`, `BUDGETS.md:30-37`, `variance.json:8-22`, `HISTORY.md` |
| Rank 1 wall share + fixed intercept | `hotspot_table.md:7`, `CPU_PROFILE.md:49-71`, `cpu_ranked.json:baseline_profile.topSelf`, `scaling_law.md:25` |
| Rank 2 parse cost | `hotspot_table.md:8`, `span_summary.json:10-17`, `cpu_profile.md:86,91-92`, `heap_summary.json:correlation.parse_content` |
| Rank 3 ArkType compile | `hotspot_table.md:9`, `cpu_ranked.json:baseline_profile.selfByCategory`, `heap_summary.json:large_string_allocation_attribution` |
| Hypothesis ledger + triangulation | `hypothesis.md:7-67` |
| Honest-gate attestation | `HONEST_GATE.md` |

## Readiness for `extreme-software-optimization`

- **Primary scoring target (rank 1, ~218 ms / 65.6% of wall; fixed intercept ~241 ms):** startup/import work before `pipeline.run`. Any pipeline-only optimization is capped by this floor — even zero per-file cost leaves ~241 ms p95, so the ≤ 165 ms p95 budget cannot be met without reducing fixed startup cost.
- **Secondary scoring target (rank 2, 78,987.5 µs = 69.0% of `pipeline.run`):** TypeScript AST parse (`parse_content`, 177 calls, ~446 µs/file). Pays off proportionally with file count.
- **Tertiary (rank 3, 56,010 µs / 13.4% self + 2.51 MiB generated strings):** ArkType CLI schema compilation at startup.
- **Do not score:** disk I/O, lock contention, off-CPU wait, `resolve_files`, or duplicate `detect_circular_dependencies` as primary levers (all rejected or negligible; `hotspot_table.md:13-15`, `hypothesis.md:14-22`).
- Golden contract for any future optimization: stdout sha256 `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980`, exit 0, empty stderr, same 177-file set, same host fingerprint, ≤ 10% p95 variance envelope.

## Explicit no-optimization statement

No production code was changed, no benchmark result was improved, and no speedup is claimed. `git diff af58aae..HEAD --stat` reports **35 files changed, 17374 insertions(+) — zero deletions and zero production-code edits**: `.skill-loop-progress.md` (1), `profiling/*.ts` (5: `install.ts`, `preload.ts`, `profile-sink.ts`, `sentinel-analysis.ts`, `sentinel-io.ts`), and `tests/artifacts/perf/**` (29, including `HISTORY.md`, `README.md`, and this run's artifacts). The `profiling/` modules are measurement-only and inactive unless `STEPDOWN_PROFILE=1` is set (`INSTRUMENTATION.md:6-22`).

Three non-blocking `@graffhyrum/rule-validator` warnings (`prefer-bun-file-io`) in `profiling/profile-sink.ts` are intentional and documented, not fixed: the sink flushes `span_summary.json`, `trace_events.json`, and `perf.profile.jsonl` from a synchronous `process.on("exit", flush)` hook (`profiling/profile-sink.ts:91-95,119-134`). `process.on("exit")` cannot await async I/O; converting to `Bun.write`/async file APIs would drop buffered spans at process exit. This is a profiling-only module outside the shipped package, so the sync writes are the correct trade-off.

## Limitations

1. **Sampler contamination:** `--heap-prof` 0.76 s (2.3× clean) and `--heap-prof-md` 1.20 s (3.6× clean); 26.3 MB heap is retained composition, not an unperturbed allocation rate, and Bun 1.5.1 `--heap-prof` captured 0 allocation call-site stacks (`heap_profile.md:64-72`, `heap_summary.json:sampler_capabilities`). `--cpu-prof-interval=100` yielded mean `timeDeltas` 278 µs (`CPU_PROFILE.md:86`).
2. **ptrace inflation:** `strace -f` raised wall 0.31 s → 0.55 s; syscall counts/bytes are reliable, traced durations are upper bounds (`IO_PROFILE.md:18`, `io.json:strace_note`). Canonical `getdents64` traced sum is 3.727 ms (`io.json`, `hotspot_table.md:11`).
3. **No kernel tuning or isolation:** bare interactive user session, no `taskset`/cgroup/`sudo sysctl` (`fingerprint.json:workload_isolation`, `tuning.json`); `perf record`/BPF off-CPU stack sampling unavailable (`OFF_CPU.md:8`). A previous heavy profiling attempt disrupted the user's applications, so this resume avoided all heap/CPU profiler reruns and variance reruns.
4. **Sample-size conservatism:** baseline n=30, scaling n=20/point; p99.9/p99.99 are conservative worst-observed sentinels, not ±5% tail estimates (`BASELINE.md:12-13`, `scaling_law.md:51`).
5. **Scaling argv caveat:** N=177 explicit-path p95 392.998 ms is ~26 ms/p50 higher than the 7-glob invocation (354.4 vs 327.9 ms in a 10+10 interleaved check), so it is not A/B-comparable to baseline p95 332.451 ms (`scaling_law.md:53`).
6. **Discarded sequential scaling trial:** first attempt showed host drift (N=177 CV 19.26%, p95 620.789 ms) and was discarded; only the interleaved run is reported (`scaling_law.md:52`).
7. **Variance envelope:** 5-rerun p95 max drift 5.31% → noise (`variance.json:14`, `HONEST_GATE.md` Q10); all 14 honest-gate questions are answered with evidence or written waivers.
