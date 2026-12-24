# Honest Gate — `20261224T204439Z` — `analyze_self_gate`

Phase 7 (HAND OFF + AUDIT). All 14 questions from `profiling-software-performance/references/HONEST-GATE-CHECKLIST.md`, answered against the artifacts in this directory. Verdict vocabulary: `pass`, `fail`, `waive:<reason>` (a waiver is a written, arguable exception, not a hidden miss). This is a **profiling-only, single-implementation** run: no optimization, no A/B winner, no speedup claim.

| # | Question | Verdict | Evidence / reason |
|---:|---|---|---|
| 1 | Is there a written scenario? | **pass** | `DEFINE.md:7-15` names `analyze_self_gate` (7 self-gate globs → 177 `.ts` files), primary metric p95 wall-time, secondary peak RSS, golden stdout sha256 + exit 0 + empty stderr, and the decision claim (rank hot paths to score for `extreme-software-optimization` with Impact × Confidence / Effort ≥ 2.0). |
| 2 | Are both sides on the same build profile? | `waive:single-implementation profile; no comparison side` | One implementation throughout: interpreted TypeScript on Bun 1.5.1 (`fingerprint.json:build_profile`). Sampler runs share the same profile; no native opt/LTO/strip flags apply. |
| 3 | Are the API surfaces matched? | `waive:single entrypoint for primary metric; scaling axis differs and is flagged in Q13` | Baseline, variance, CPU, heap, I/O, off-CPU, and golden checks all invoke `bun src/cli.ts analyze <7 globs>` (`BASELINE.md:35-39`). The secondary scaling axis passes explicit paths instead (`scaling_law.md:10,53`), so its N=177 point is not A/B-comparable to the baseline. |
| 4 | Are PRAGMAs / tuning knobs identical? | `waive:no database; kernel tuning not applied` | `tuning.json` and `fingerprint.json:tuning_applied` record read-only observed state (`governor=performance`, `smt_active=1`, `perf_event_paranoid=4`, `yama_ptrace_scope=1`), with no `sudo sysctl` or `taskset` applied at any phase. |
| 5 | Is the workload the project's actual use case? | **pass** | The command is the exact `stepdown` check of `bun run vet` on this repository's 177 TypeScript source/test files — the real self-gate developers and CI run, not a synthetic microbenchmark. |
| 6 | Is the fixture the same on both sides? | `waive:single fixture; verified stable across all phases` | Same 177-file tree; `git diff af58aae..HEAD --stat` = 35 files, only `.skill-loop-progress.md`, `profiling/*.ts`, and `tests/artifacts/perf/**` — **zero production code changes**. Golden stdout sha256 `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` holds on 30/30 baseline samples, 100/100 variance samples, all warmups, and every profiled run. |
| 7 | Is warmup symmetric? | **pass** | Baseline: 3 warmups + 30 measured (`BASELINE.md:17`); variance: 2 warmups + 20 measured × 5 reruns (`variance.json:10-11`); scaling: 3 round-robin warmups + 20 measured/point interleaved (`scaling_law.md:12`). All warm the same warm-cache page cache with the same command family. |
| 8 | Is N high enough? | `waive:N=30 baseline / N=20 per point meets ≥20, but <1000 for tight tail percentiles` | `BASELINE.md:10-17` (n=30, CV 3.13%), `variance.json` (20 × 5 = 100 extra samples), `scaling_law.md:12,51` (20/point, CV 3.58–7.81%). p99.9/p99.99 are labeled *conservative worst-observed* sentinels (`BASELINE.md:12-13`, `hotspot_table.md:23`), not ±5% percentile estimates (`STATISTICAL-RIGOR.md` needs ~2000 samples for p99 ±5%). |
| 9 | Is the host quiet? | `waive:bare interactive session; no isolation or approved tuning` | `fingerprint.json:workload_isolation` (`taskset: null`, `cgroup` interactive user session, `bare: true`, no `rch`), `fingerprint.json:tuning_applied` (`not applied`). The 5-rerun variance check (5.31% drift) and baseline CV 3.13% show the host was quiet enough for the primary metric; heavy sampler phases ran without dedicated isolation and one earlier profiling attempt impacted the user's applications, so sampler numbers are treated as contaminated/relative only. |
| 10 | Does the p95 variance envelope hold? | **pass** | 5 same-host reruns: p95 332.208, 341.828, 338.716, 327.602, 350.115 ms vs baseline p95 **332.451 ms** → **max drift 5.31% → noise** (≤ 10% envelope; 0 reruns > 10%, 0 consecutive > 10%, none > 20%). `variance.json:8-22`, `BASELINE.md:51-55`. |
| 11 | Is the reporting three-tier (not binary)? | `waive:no A/B comparison tiers exist in a single-implementation profile` | No `BelowParity` / `ParityToMargin` / `HealthyMargin` classification applies. Budget status is reported directly: p95 332.451 ms vs ≤ 165 ms (**2.02×** over), peak RSS 189.29 MiB vs ≤ 100 MiB (**1.89×** over), `BASELINE.md:63-65`. |
| 12 | Are losses published alongside wins? | `waive:no optimization, no wins; all negative findings published` | No improvement is claimed. All 9 hotspot rows (`hotspot_table.md`) and all 14 hypotheses (`hypothesis.md:9-22`), including 9 rejections (disk I/O, lock contention, rules dominance, `resolve_files`, duplicate cycle detection as primary, etc.), are published with evidence. |
| 13 | Is apples-to-oranges flagged in-source? | **pass** | `scaling_law.md:53` flags the explicit-177-argv vs 7-glob difference with a 10+10 interleaved check (p50 354.4 ms explicit vs 327.9 ms globs, ~26 ms argv overhead): N=177 p95 392.998 ms is **not** a direct A/B replacement for baseline 332.451 ms. `IO_PROFILE.md:18`, `heap_profile.md:64-72`, `CPU_PROFILE.md:86`, `OFF_CPU.md:8` flag ptrace/sampler contamination in-source. |
| 14 | Is the result reproducible from the spec? | **pass** | `fingerprint.json`, `tuning.json`, `golden.out`, `golden_checksums.txt`, `baseline.json`, `variance.json`, `scaling_law.json`, `span_summary.json`, `trace_events.json`, `perf.profile.jsonl`, `cpu.cpuprofile`, `cpu_ranked.json`, `heap_summary.json`, `io.json`, `off_cpu.json`, git SHA `af58aae`/`c0c2315`/`9ab5cdd`, exact commands in `BASELINE.md`, `INSTRUMENTATION.md`, `IO_PROFILE.md`, `OFF_CPU.md`, `heap_profile.md`, `CPU_PROFILE.md`. Helper analysis scripts live outside the repo at `/tmp/opencode/perf/` (raw strace logs at `/tmp/opencode/perf/io/`). |

## Variance envelope and fingerprint comparability

- **Envelope** (`DEFINE.md:53-61`, `BUDGETS.md:24-28`): ≤ 10% same-host p95 drift = noise; > 10% = investigate; > 20% or 3 consecutive > 10% = escalate. Observed max drift **5.31%** (`variance.json:14`) → noise, no escalation.
- **Fingerprint** (`fingerprint.json`): AMD Ryzen 9 7950X, 16 cores / 32 threads, 63864996 kB RAM, `/dev/nvme1n1p5` MSI M480 2TB ext4 (`rw,relatime`), Ubuntu 26.04.1 LTS, Linux 7.0.0-48-generic, Bun 1.5.1 (`1.5.1-canary.1+f4d77acea`), warm cache, kernel tuning not applied. Every Phase 3–7 artifact belongs to this same host/governor/filesystem/toolchain; `BASELINE.md:5` documents that the baseline commit `c0c2315` differs from the fingerprint commit `af58aae` only by committed docs/artifacts (zero production code changes). No cross-host comparison is claimed.

## Sample-size conservatism

- Baseline n=30 after 3 warmups (`BASELINE.md:17`); variance n=20 × 5 = 100 additional golden-checked samples (`variance.json`); scaling n=20 per each of 5 points (`scaling_law.md:12`).
- Nearest-rank `sorted[ceil(p * N) - 1]` percentiles (`BASELINE.md:25`). With n < 1000, p99.9 and p99.99 are *conservative worst-observed* sentinels equal to the sample max (335.681 ms, `BASELINE.md:12-14`); scaling p99 is likewise conservative worst-observed (`scaling_law.md:51`). No ±5% tail precision is asserted.

## Sequential-drift discarded trial

- The first scaling attempt ran points back-to-back in sequential order (N=1, 10, 50, 100, 177; 16 samples/point) and showed monotonic host drift within the N=177 block: **CV 19.26%, p95 620.789 ms**. It was **discarded as confounded** and replaced by the interleaved alternating-direction run (20 samples/point, all CVs 3.58–7.81%) reported in `scaling_law.md:52`. `scaling_law.json` contains only the interleaved measurements; the discarded numbers are not cited as evidence anywhere in the hotspot or hypothesis ledgers.

## Explicit-177-argv scaling comparability caveat

- Baseline uses 7 glob arguments; the scaling axis uses 177 explicit paths (`scaling_law.md:10`). A 10+10 same-host interleaved check measured p50 **354.4 ms (explicit)** vs **327.9 ms (globs)** ≈ 26 ms of argv/explicit-path overhead. Therefore N=177 p95 **392.998 ms** cannot be compared directly against baseline p95 **332.451 ms**; only the scaling *shape* (sublinear 1.777× p95 for 177× files) and the affine fixed intercept (`240.985 + 0.9287 × N` ms, R²=0.930) transfer (`scaling_law.md:25,53`).

## Sampler overhead contamination and ptrace duration inflation

- **Heap samplers** (`heap_profile.md:64-72`): `--heap-prof` ran 0.76 s wall (**2.3×** clean 0.31 s), 209.2 MiB RSS, 69,082 minor faults; `--heap-prof-md` ran 1.20 s (**3.6×** clean), 481.2 MiB RSS, 146,044 minor faults. The 26.3 MB (27,670,796 B, 174,107 objects) snapshot describes **retained composition**, not an unperturbed allocation rate; Bun 1.5.1 `--heap-prof` recorded **0 allocation call-site stacks** (`heap_summary.json:sampler_capabilities`).
- **CPU sampler** (`CPU_PROFILE.md:86`): `--cpu-prof-interval=100` produced 1501 samples over 418.3 ms (mean `timeDeltas` 278 µs, not 100 µs); frames weighted by `timeDeltas`. Two independent uninstrumented runs gave repeatable top self frames (18.1% / 17.8% TS module IIFE; 11.3% / 12.0% `keys`), but absolute profiled wall time is not a clean p95 measurement.
- **Instrumentation preload** (`OFF_CPU.md:43-48`): event-loop delay p50 ≈ 1.3 ms (1 ms quantization floor) with occasional 80–93 ms stalls in 2/4 runs, including with the pass-3 spans preload; spans and sentinel wrappers add overhead, so span sums are used for attribution, never as a substitute for the clean baseline p95.
- **ptrace / `strace`** (`IO_PROFILE.md:18`, `io.json:strace_note`): `strace -f` inflated wall from **0.31 s → 0.55 s** and inflated per-call syscall durations via ptrace stops. Syscall **counts and byte totals are reliable; traced durations are upper bounds**. Canonical `getdents64` traced duration is **3.727 ms** (241 calls, p50 12 µs, p95 35 µs, `io.json:file_discovery.traced_metadata_durations_ms.getdents64` and `/tmp/opencode/perf/io/io_analysis.json:metadata.getdents64`), matching `hotspot_table.md:11`; the earlier 6.768 ms line in `IO_PROFILE.md:34` was a stale parse and was corrected in this pass.

## Attestation

```
scenario: analyze_self_gate
run_id: 20261224T204439Z
git_sha: af58aaebc417f811bcd6443ae8579ad76e7baab2 (fingerprint/capture);
         c0c231542586bfa1c2ba9b0943c1e0e21d2fbe07 (baseline/variance);
         9ab5cdd5df335ebc369cc01745107e150b69f5ac (I/O)
host_fingerprint: tests/artifacts/perf/20261224T204439Z/fingerprint.json
variance_check: 5.31% max p95 drift -> noise
optimization_performed: none
production_code_changed: none
attested_by: profiling-software-performance Pass 7 (HAND OFF + AUDIT)
```
