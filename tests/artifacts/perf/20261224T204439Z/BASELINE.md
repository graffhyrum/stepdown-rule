# Baseline — analyze_self_gate — 2026-12-24 — c0c231542586bfa1c2ba9b0943c1e0e21d2fbe07

Run ID: `20261224T204439Z`
Phase: 3 (BASELINE), captured *before* any instrumentation or optimization.
Fingerprint: `fingerprint.json` (captured at `af58aaebc417f811bcd6443ae8579ad76e7baab2`; baseline at `c0c2315` differs only by committed pass-1 docs/artifacts — `git diff --stat af58aae c0c2315` shows zero production code changes). Same host, same governor, same filesystem, same toolchain, warm cache, kernel tuning not applied.

| Metric          | Value        | Notes                                     |
|-----------------|-------------:|-------------------------------------------|
| p50             |   316.371 ms | nearest-rank on 30 warm samples           |
| p95             |   332.451 ms | primary metric; budget ≤ 165 ms (2.02× over provisional budget) |
| p99             |   335.681 ms |                                           |
| p99.9           |   335.681 ms | *conservative worst-observed* (samples < 1000) |
| p99.99          |   335.681 ms | *conservative worst-observed* (samples < 1000) |
| max             |   335.681 ms |                                           |
| min             |   299.029 ms |                                           |
| mean            |   317.573 ms | CV 3.13%; MAD 8.176 ms                    |
| samples         |            30 | 3 warmups, then 30 measured invocations  |
| throughput      |    3.15 ops/sec | 1000 / mean wall-clock ms; single sequential invocation per sample |
| peak RSS        |   189.29 MiB | 193832 KiB, `/usr/bin/time -v`; budget ≤ 100 MiB (1.89× over provisional budget) |
| heap high-water |      n/a     | not measured in Phase 3 (no allocator profiling yet); see Phase-5 `heap_profile.md` / `heap_summary.json` for a later `--heap-prof` snapshot of 26.3 MB (27,670,796 B, 174,107 objects, 57.5% self `code`) from a perturbed run (0.76 s wall, 2.3× clean) — retained composition only, not an unperturbed Phase-3 high-water mark |
| process CPU avg |        261 % | `/usr/bin/time -v` (user 0.72s + sys 0.09s / wall 0.31s; multi-core Bun runtime) |
| golden check    |         PASS | stdout sha256, exit 0, empty stderr on **all 30** measured samples + all warmups + dedicated RSS run |
| tests           |         PASS | `env -u NO_COLOR TERM=xterm-256color bun run vet --quiet` (all 9 steps, exit 0) |

Percentile method: nearest-rank `sorted[ceil(p * N) - 1]` on ascending wall-clock ms, recorded via `performance.now()` around the spawned process through stdout/stderr drain and exit. Raw samples are in `baseline.json`.

## Run command

Wall-clock harness (Bun/TypeScript at `/tmp/opencode/perf/baseline.ts`, outside the repository, `baseline` mode: 3 warmups + 30 measured runs, golden-checked per sample):

```
bun /tmp/opencode/perf/baseline.ts baseline
```

Each measured invocation is exactly:

```
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

Peak RSS and process CPU avg (dedicated run, preceded by one warmup invocation of the same command; stdout redirected to `/tmp/opencode/perf/time_v_baseline.out`, stderr to `/tmp/opencode/perf/time_v_baseline.txt`):

```
/usr/bin/time -v bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts" > /tmp/opencode/perf/time_v_baseline.out 2> /tmp/opencode/perf/time_v_baseline.txt
```

`Maximum resident set size (kbytes): 193832` → 193832 / 1024 = 189.29 MiB.
`Percent of CPU this job got: 261%`.
That dedicated run's stdout also matched the golden sha256 and exit status 0.

## Variance snapshot (5 reruns on the same host)

Harness: `bun /tmp/opencode/perf/baseline.ts variance` — 5 independent reruns, each with 2 warmups + 20 measured invocations (100 golden-checked samples total).

p95 values (ms): 332.208, 341.828, 338.716, 327.602, 350.115 — baseline p95 332.451 ms → **max drift 5.31% → noise** (≤ 10% envelope; 0 reruns > 10%, so no investigate/escalate). All 5 reruns passed golden equivalence. Full per-rerun p50/p95/p99/mean/CV/throughput/raw samples in `variance.json`.

## Golden check

Expected stdout sha256: `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` (`\nFound 2 circular dependencies in 177 files\n`, 44 bytes), exit code `0`, empty stderr (sha256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`).

Checked on every sample: 30/30 baseline samples, 100/100 variance rerun samples, all warmups, and the dedicated `/usr/bin/time -v` run — 0 failures. Golden equivalence holds for the entire Phase 3 baseline.

## Budget status

The Phase-1 budgets in `BUDGETS.md` are 0.5× provisional calibration targets: p95 ≤ 165 ms, peak RSS ≤ 100 MiB. This unoptimized baseline measures p95 332.451 ms (2.02× budget) and peak RSS 189.29 MiB (1.89× budget), matching the 12-run calibration (p95 329.0 ms, peak RSS 197.3 MiB) within noise. Later optimization passes must close the gap under the same fingerprint and golden contract.
