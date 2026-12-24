# DEFINE — analyze_self_gate

Run ID: `20261224T204439Z`
Git SHA at HEAD: `af58aaebc417f811bcd6443ae8579ad76e7baab2`
Phase: 1 (DEFINE) through 7 (HAND OFF + AUDIT) complete — 7-phase profile with no optimization. Phase-3 baseline, Phase-4 instrumentation, Phase-5 profiling (CPU/heap/I/O/off-CPU), and Phase-6 interpretation (hotspots, scaling law, hypotheses) are recorded in this directory; no production code was changed.

## Scenario

`analyze_self_gate` — run this repository's own stepdown analyzer in check mode over the seven self-gate globs:

```shell
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

At HEAD this resolves to exactly 177 TypeScript files: `src` 114, `tests` 33, `quality-gate` 18, `distribution` 5, `git-hooks` 3, `mutation-testing` 2, `test-support` 2. This is the same file set as the `stepdown` step of `bun run vet`, minus the check-only gate wrapper. No files are written by the command.

## Metric

- Primary: **p95 wall-time per invocation** (milliseconds), from ≥ 20 warm measurement runs in Phase 3.
- Secondary: **peak RSS** (MiB, from `/usr/bin/time -v` `Maximum resident set size` in KiB divided by 1024), plus p50/p99/max wall-time and process CPU%.
- Correctness gate: golden output equivalence (below). A faster run that changes stdout or exit code is invalid.

## Budget

Concrete numeric target on the declared reference host (`fingerprint.json`, warm cache, no kernel tuning):

| Metric | Phase-1 provisional calibration | Budget | Basis |
|---|---:|---:|---|
| p95 wall-time | 329.0 ms (12 warm calibration runs, max 329.0 ms) | **≤ 165 ms** | 0.5 × provisional p95 |
| peak RSS | 197.3 MiB (202024 KiB, single `/usr/bin/time -v` run) | **≤ 100 MiB** | 0.5 × provisional peak RSS |

The 0.5× default follows `profiling-software-performance` METHODOLOGY.md Phase 1. Phase 3 has since confirmed the baseline on the same fingerprint with 30 warm samples plus 5 variance reruns (`BASELINE.md`, `variance.json`): canonical p95 **332.451 ms** (vs 329.0 ms calibration, within the 5.31% noise envelope) and canonical peak RSS **189.29 MiB** (vs 197.3 MiB calibration). The budgets below therefore stand at **≤ 165 ms p95** (2.02× gap) and **≤ 100 MiB peak RSS** (1.89× gap), with no optimization performed in this run.

## Golden output

`golden_checksums.txt` holds the sha256 of stdout for `analyze_self_gate`:

```
c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980  golden.out
```

Exact stdout (44 bytes): `\nFound 2 circular dependencies in 177 files\n`.
Exit code: `0`. Stderr: empty (sha256 of empty input `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`).

Any later pass must reproduce all three (stdout sha256, exit code 0, empty stderr). Artifacts added under `tests/artifacts/perf/` are `.md`, `.json`, and `.txt`, so the `tests/**/*.ts` glob still selects 177 files and the golden checksum stays unchanged.

## Scope boundary

In scope: warm-cache `analyze` mode on the seven self-gate globs, 177 files, single invocation per sample, same host and fingerprint.

Out of scope: `fix`, `doctor`, and `agents` subcommands; `fixtures/`; cold-cache runs; cross-host comparison; kernel or CPU tuning; changes to production code (`src/`, `quality-gate/`, etc.); any optimization. Profiling-only instrumentation (`profiling/`) and the secondary scaling axis (defined below) were executed during Phases 4–6 of this run.

## Variance envelope

Same-host p95 drift (source: SKILL.md "Metrics You Report"):

- ≤ 10% drift vs prior same-host run → noise, ignore
- > 10% → investigate
- > 20%, or 3 consecutive > 10% → escalate

A/B comparisons crossing a fingerprint boundary (CPU model, kernel major, filesystem, governor, `no_turbo`, SMT, build profile) are invalid.

## Secondary scaling axis (later pass)

File count N ∈ {1, 10, 50, 100, 177} drawn from the same 177-file self-gate set. Selection rule for reproducibility: list every `.ts` file under the seven roots recursively, sort paths lexicographically, then take indices `round(i × (177 − 1) / (N − 1))` for `i = 0 … N − 1` (N=1 uses index 0). This yields unique evenly-spaced samples with directory proportions close to the full set:

| N | distribution | git-hooks | mutation-testing | quality-gate | src | test-support | tests |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| 10 | 1 | 0 | 0 | 1 | 6 | 0 | 2 |
| 50 | 2 | 1 | 0 | 5 | 32 | 0 | 10 |
| 100 | 3 | 2 | 1 | 10 | 64 | 1 | 19 |
| 177 | 5 | 3 | 2 | 18 | 114 | 2 | 33 |

Command-line invocation for point N uses the same `bun src/cli.ts analyze <file...>` entrypoint with the N selected paths; record p50/p95/p99 wall-time, peak RSS, p95 multiple vs N=1, amortized p95/file, stdout sha256, and exit code at each point. Same budget envelope and golden-equivalence rule apply per point, with per-point checksums recorded in that pass.

To regenerate the sorted list: `bun -e 'import {readdirSync} from "node:fs"; import {join} from "node:path"; const r=["src","quality-gate","git-hooks","mutation-testing","distribution","tests","test-support"]; const w=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?w(join(d,e.name)):(e.isFile()&&e.name.endsWith(".ts")?[join(d,e.name)]:[])); console.log(r.flatMap(w).sort().join("\n"));'`

## Stakeholder / requester

Orchestrator of the `profiling-software-performance` loop. Decision hinging on this profile: which hot path in `analyze_self_gate` to score and optimize in later passes using Impact × Confidence / Effort ≥ 2.0.
