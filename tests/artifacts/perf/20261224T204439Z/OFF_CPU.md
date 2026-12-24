# OFF-CPU / CONTENTION PROFILE — `analyze_self_gate`

Run ID `20261224T204439Z` · Phase 5 (PROFILE — wall vs CPU, event-loop blocking, futex/contention) · measurement only.
Machine-readable data: `off_cpu.json`. Instrumentation helpers live in `/tmp/opencode/perf/`, **not** in the repo.

## Kernel tuning status (explicit)

**Kernel tuning was NOT applied** (no approval; requires sudo and global state change). Observed state from `tuning.json`: `kernel.perf_event_paranoid=4`, `kernel.kptr_restrict=1`, `kernel.nmi_watchdog=1`, `kernel.yama.ptrace_scope=1`. **Kernel-stack off-CPU sampling (`perf record`, `offcputime-bpfcc`) is unavailable.** User-space substitutes used: `/usr/bin/time -v`, `node:perf_hooks.monitorEventLoopDelay`, `/proc/<pid>/task` polling, and `strace -c -f`.

## Exact commands (warmup first)

```shell
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
/usr/bin/time -v bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
OFFCPU_OUT=/tmp/opencode/perf/offcpu/event_loop.json bun --preload /tmp/opencode/perf/offcpu_preload.ts src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
WATCH_OUT=/tmp/opencode/perf/offcpu/thread_states.json bun /tmp/opencode/perf/watch_threads.ts
strace -c -f -o /tmp/opencode/perf/io/strace_c.txt bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

Golden check on all profiled commands: stdout sha256 `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980`, exit 0, empty stderr.

## Wall time vs process CPU

From clean `/usr/bin/time -v` (`/tmp/opencode/perf/io/clean.time.txt`, summarized in `off_cpu.json:wall_vs_cpu`) and pass-2 `BASELINE.md`:

| Metric | Clean timed run | Pass-2 baseline (30 runs) |
|---|---:|---:|
| Wall time | 0.31 s | p50 316.371 ms, **p95 332.451 ms**, p99 335.681 ms |
| User + system CPU | 0.73 s + 0.09 s = 0.82 s | — |
| Process CPU % | **265%** | **261%** |
| Voluntary / involuntary context switches | 4,703 / 114 | — |
| Major / minor page faults | 0 / 42,998 | — |
| Peak RSS | 197,720 KiB (193.09 MiB) | 189.29 MiB |

**Interpretation:** CPU% > 100% reflects Bun's parallel JIT/GC/I/O worker threads, so wall time ≠ single-thread CPU time. 0.82 CPU-seconds over 0.31 s wall ≈ 2.65 core-equivalents: the process is compute-saturated, not waiting. Note `process.cpuUsage()` and `process.resourceUsage()` in Bun 1.5.1 report process-wide CPU (848.657 ms over 315.666 ms elapsed = 268.85%), not main-thread CPU; therefore main-thread blocking is measured independently below.

## Main-thread event-loop delay

`monitorEventLoopDelay({resolution: 1})` in `/tmp/opencode/perf/offcpu_preload.ts` (Bun exposes `min/max/mean/stddev/percentile`, not `countExceeds`; 1 ms resolution floor):

| Run | p50 | p95 | p99 | max | Mean |
|---|---:|---:|---:|---:|---:|
| uninstrumented 1 | 1.371 ms | 3.273 ms | 9.159 ms | 10.600 ms | 1.800 ms |
| uninstrumented 2 | 1.294 ms | 5.890 ms | 12.141 ms | 81.199 ms | 3.088 ms |
| uninstrumented 3 | 1.346 ms | 3.535 ms | 8.249 ms | 11.633 ms | 1.830 ms |
| with pass-3 spans preload | 1.292 ms | 8.454 ms | 81.920 ms | 92.602 ms | 4.247 ms |

p50 ≈ 1.3 ms is essentially the 1 ms quantization floor — **no sustained main-thread blocking**. Occasional ~80–93 ms stalls in 2/4 runs are synchronous stretches consistent with pass-4's 75.7 ms self TypeScript module-eval IIFE (`CPU_PROFILE.md`) or GC, not I/O or lock waits.

## Thread states / wchan (external `/proc` polling, 2 ms interval)

`/tmp/opencode/perf/watch_threads.ts` sampled 142 times over 326.422 ms (`off_cpu.json:thread_state_sampling`):

| Metric | Value |
|---|---|
| Main thread state | **R 131/142 (92.3%)**, S 5 (3.5%), Z 6 (teardown) |
| Main thread `wchan` while sleeping | `ep_poll` ×2, `futex_do_wait` ×2, `0` ×138 |
| Uninterruptible disk I/O (`D`) | **0 in all 142 samples and across all threads** |
| Running threads (`R`) | mean 2.61, max 8 (matches 261–265% CPU) |
| Sleeping threads (`S`) | mean 20.62, max 30; active wchan `futex_do_wait` |
| Thread count ramp | 1 → 20 by ~23 ms → 26 by ~91 ms → 32 at ~304 ms |

## Futex / contention accounting

`strace -c -f` (`/tmp/opencode/perf/io/strace_c.txt`): **17,520 `futex` calls (916 errors), 3.370 s reported = 97.48% of traced syscall time**, across 28 threads. In the timestamped strace timeline (`/tmp/opencode/perf/io/timeline_analysis.json`), ~10 worker threads simultaneously park in `futex_do_wait` for ~87 ms starting ~25–26 ms after exec, coincident with the startup thread ramp.

**Caveats:** `strace -f` inflates wall time (0.55 s vs 0.31 s clean) and futex durations via ptrace stops; futex time is summed over threads (8.5 s thread-time, not wall time). These are **Bun worker-pool idle parking**, not application lock contention — the main thread is `R` in 92.3% of samples and only enters `futex_do_wait` in 2 samples near process teardown (~302–304 ms).

## Where off-CPU time goes

1. **Bun runtime startup / thread-pool parking** — 1 → 28 threads in first ~25 ms, ~20.6 threads sleeping in `futex_do_wait` on average. Real thread-time, negligible main-thread wall impact.
2. **Syscall waits** — 4,703 voluntary context switches, 0 major page faults, 0 `D`-state samples; `ep_poll`/`futex_do_wait` only 4/5 main-thread sleeping samples. Not disk or lock bound.
3. **Remaining wall time is on-CPU, not off-CPU** — 65.6% (~218 ms of 332.451 ms p95) is outside `pipeline.run` (`CPU_PROFILE.md`), dominated by Bun startup + TypeScript module evaluation (pass-4 `typescript_module_init` 18.5%, `keys` 11.3%, `arktype_schema` 13.4%) and the 177-file AST parse (`typescript_parser_ast` 30.3%).

## Verdict

**Off-CPU / contention is not a p95 contributor.** The main thread is on-CPU 92.3% of observed samples, has p50 event-loop delay ~1.3 ms and p95 3.3–8.5 ms, and never enters uninterruptible disk wait. Kernel-stack off-CPU flamegraphs could not be collected because kernel tuning was not applied (`perf_event_paranoid=4`, `kptr_restrict=1`, `nmi_watchdog=1`); user-space evidence consistently rejects an I/O-wait or lock-contention explanation.

## Regeneration

Run the commands above from `/home/graff/projects/stepdown-rule`; helper sources are `/tmp/opencode/perf/offcpu_preload.ts`, `/tmp/opencode/perf/watch_threads.ts`, and `/tmp/opencode/perf/build_offcpu_summary.ts`.
