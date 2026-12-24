# Scaling law — `20261224T204439Z` — `analyze_self_gate` (secondary file-count axis)

Run ID: `20261224T204439Z` · Phase 6 (INTERPRET) · measurement only, no production code changes.
Fingerprint: `fingerprint.json` (AMD Ryzen 9 7950X, ext4 NVMe, Bun 1.5.1, warm cache, kernel tuning **not** applied; `tuning.json`). Machine-readable data: `scaling_law.json` (includes every selected path and raw sample).

Axis: **file count N ∈ {1, 10, 50, 100, 177}** from the 177-file self-gate set defined in `DEFINE.md`.

Selection rule: lexicographically sort all `.ts` under the seven self-gate roots (`src`, `quality-gate`, `git-hooks`, `mutation-testing`, `distribution`, `tests`, `test-support`); N=1 takes index 0; N>1 takes indices `round(i × (177 − 1) / (N − 1))` for `i = 0 … N − 1`. Resulting root distributions match `DEFINE.md` exactly (e.g. N=100: `src` 64, `tests` 19, `quality-gate` 10, `distribution` 3, `git-hooks` 2, `mutation-testing` 1, `test-support` 1).

Invocation per point: `bun src/cli.ts analyze <N selected files>` (explicit paths, no globs).

Samples per point: **20 warm measured samples** after 3 round-robin warmups across all points; rounds interleaved across the 5 points with alternating direction to spread host drift evenly. Percentiles use nearest-rank `sorted[ceil(p * N) - 1]` on wall-clock ms measured around process spawn through stdout/stderr drain and exit.

| Size (N) | p50 ms | p95 ms | p99 ms | Throughput ops/s | p95 multiple vs N=1 | Amortized p95/file (ms) | CV % | Peak RSS (MiB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|     1 | 207.821 | 221.181 | 223.751 | 4.76 |  1.000× | 221.181 | 3.58 | 116.12 |
|    10 | 238.297 | 247.787 | 264.526 | 4.21 |  1.120× |  24.779 | 4.20 | 124.76 |
|    50 | 276.239 | 313.899 | 343.879 | 3.55 |  1.419× |   6.278 | 6.47 | 144.70 |
|   100 | 306.374 | 342.963 | 380.474 | 3.20 |  1.551× |   3.430 | 6.46 | 164.83 |
|   177 | 361.411 | 392.998 | 468.270 | 2.73 |  1.777× |   2.220 | 7.81 | 189.13 |

**Verdict: strongly sublinear (affine linear with a large fixed intercept) — no superlinear blow-up.**

- 177× more files costs only **1.777× p95**; amortized p95/file collapses from **221.181 ms** at N=1 to **2.220 ms** at N=177 (−99.0%).
- Least-squares affine fit on p95: `p95(N) ≈ 240.985 + 0.9287 × N` ms (R² = 0.930); on p50: `p50(N) ≈ 223.399 + 0.8081 × N` ms (R² = 0.965). Marginal file cost ≈ **0.81–0.93 ms/file**; fixed cost ≈ **223–241 ms**, i.e. **~61% of the N=177 p95 (240.985 / 392.998)** and ~73% of the Phase-2 baseline p95 (240.985 / 332.451).
- RSS grows gently from 116.12 MiB (N=1) to 189.13 MiB (N=177), consistent with a large constant runtime baseline plus ~0.41 MiB/file of AST/analysis state; no alloc cliff.
- All per-point CVs are 3.58–7.81% (< 10% statistical-rigor envelope); no >10% variance escalation.

**Implication — where optimization effort belongs:**

1. **First priority: the ~223–241 ms fixed startup/import floor.** It is paid on every invocation regardless of N, matches `CPU_PROFILE.md`'s non-pipeline attribution (~218 ms / 65.6% of the 332.451 ms baseline p95 outside `pipeline.run`), and is driven by Bun VM startup + `typescript.js` module evaluation (`(anonymous)@typescript.js:16` 18.1% self / 32.0% total, `keys` 11.3% self) + ArkType CLI schema compile (`arktype_schema` 13.4% self). Cutting per-file parse alone cannot beat the fixed floor; even zero per-file cost leaves ~241 ms p95.
2. **Second priority: the ~0.93 ms/file marginal cost.** This is the `pipeline.run` work (`span_summary.json`: `parse_content` 78,987.5 µs / 177 = 446 µs/file, `build_rule_context` 14,154.3 µs = 80 µs/file, `rule.analyze:nested` 11,925.5 µs = 67 µs/file, `resolve_files` + `read_file` 17,215.7 µs = 97 µs/file) plus per-file overhead. It scales linearly, so any per-file reduction pays off proportionally at self-gate scale (177 files ≈ 114 ms `pipeline.run` wall).
3. **Do not spend effort on lock/contention or disk I/O scaling.** A superlinear curve would have been the signature of lock thrash or an allocation cliff; the measured sublinear curve, 0 major page faults (`io.json`), main thread `R` in 92.3% of samples (`off_cpu.json`), and `typescript_module_init` + `typescript_parser_ast` dominating CPU (`cpu_ranked.json`) all say CPU/startup-bound.

## Determinism and golden verification (per point)

The primary golden `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` (`\nFound 2 circular dependencies in 177 files\n`) applies **only to N=177**. Every point is deterministic across its 20 measured samples and 3 warmups (single stdout sha256, single stderr sha256, single exit code).

| N | stdout sha256 | exit code | stderr sha256 | 20/20 identical |
|---:|---|---:|---|---|
|   1 | `f8377bcb61739149747c753bb432a950d6965033a018245143b6884e8716649f` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (empty) | yes |
|  10 | `bddd8d80e8d66358a5dad2b90dd59a8356ea5407a5a1f8c88402f31b281c47de` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (empty) | yes |
|  50 | `c40e9750d7aa254fc2b98c1c8cab4045eafa332b7842128da93d32137427eb81` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (empty) | yes |
| 100 | `824bb7fa0ba499e1b0a5f104ed079e45387182284d9cb67e3e4efa038b65d214` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (empty) | yes |
| 177 | `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` (primary golden ✓) | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (empty) | yes |

Dedicated `/usr/bin/time -v` runs at each point also matched the per-point stdout sha256 and exit 0.

## Notes on statistical rigor and comparability

- With 20 samples per point, p99 is the **conservative worst-observed** tail sentinel, not a ±5% percentile estimate (`STATISTICAL-RIGOR.md`: ~2000 samples needed for p99 ±5%). p99.9/p99.99 are deliberately not reported.
- **Discarded first trial:** an earlier sequential-order run (N=1, 10, 50, 100, 177 back-to-back, 16 samples/point) showed monotonic host drift within the N=177 block (CV 19.26%, p95 620.789 ms) and was discarded as confounded; the interleaved run above replaces it. `scaling_law.json` contains only the interleaved measurements.
- **Harness difference vs Phase-2 baseline:** this axis passes 177 explicit paths, whereas the `BASELINE.md` command passes 7 globs. A 10+10 interleaved check on the same host measured p50 354.4 ms (explicit) vs 327.9 ms (globs), ~26 ms of argv/explicit-path overhead. Therefore the N=177 scaling point (p95 392.998 ms) is not a direct A/B replacement for the baseline p95 (332.451 ms); both agree on the scaling shape and on the ~223–241 ms fixed-cost intercept.
