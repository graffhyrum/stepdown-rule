# Performance Budgets

Baseline performance contract for `@graffhyrum/stepdown-rule`. Updated when a measured improvement earns a tighter budget — never relaxed without a written reason. Run `20261224T204439Z` covers Phases 1–7 (profile only, no optimization). The Phase-3 baseline confirmed the 0.5× targets on the same fingerprint (`BASELINE.md`, `variance.json`, max drift 5.31% → noise); canonical baseline p95 **332.451 ms** (2.02× over the ≤ 165 ms budget) and peak RSS **189.29 MiB** (1.89× over the ≤ 100 MiB budget).

## Optimization workflow

1. Profile — measure before changing anything
2. Change — apply one optimization
3. Prove — behavior unchanged (golden) AND performance improved

## Hardware + Environment Baseline

From `fingerprint.json` in this directory:

- CPU: AMD Ryzen 9 7950X 16-Core Processor, 1 socket, 16 cores, 32 threads, SMT active, governor `performance`, AMD boost `1`
- RAM: 63864996 kB (~60.9 GiB); Swap: 49520632 kB (~47.2 GiB); MemAvailable at capture: 20874168 kB
- Storage: `/dev/nvme1n1p5`, MSI M480 2TB, ext4, `rw,relatime,errors=remount-ro`
- OS: Ubuntu 26.04.1 LTS, Linux 7.0.0-48-generic (x86_64)
- Toolchain: Bun 1.5.1 (`1.5.1-canary.1+f4d77acea`), Node v24.22.1, project TypeScript 6.0.3, global tsc 7.1.2
- Build profile: interpreted TypeScript on Bun; no native compilation, opt-level / LTO / codegen-units / debug-info / strip flags do not apply
- Workload isolation: bare user session, no `taskset`, no benchmark cgroup, no `rch`
- Cache state: warm; kernel tuning: not applied (approval not given)

## Variance envelope

- ≤ 10% p95 drift on the same host → noise
- > 10% → investigate; > 20% or 3 consecutive > 10% → escalate
- Any change in CPU model, kernel major, filesystem, governor, `no_turbo`, SMT, or build profile invalidates prior numbers

## Budgets by surface

| Surface | Confirmed baseline | Budget | Notes |
|---|---:|---:|---|
| `analyze_self_gate` p95 wall-time (177 files) | **332.451 ms** | **≤ 165 ms** | 30 warm samples + 5 variance reruns (`BASELINE.md`, `variance.json`); 0.5× baseline p95, gap 2.02× |
| `analyze_self_gate` peak RSS (177 files) | **189.29 MiB** (193832 KiB) | **≤ 100 MiB** | dedicated `/usr/bin/time -v` run (`BASELINE.md:19`); 0.5× baseline peak RSS, gap 1.89× |
| `analyze_self_gate` golden stdout sha256 | `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` | identical | with exit code 0 and empty stderr; mandatory on every pass |
| Scaling axis N ∈ {1, 10, 50, 100, 177} | p95 221.181 → 392.998 ms (N=1→177, explicit paths) | p95 monotonic in N | measured in Phase 6 (`scaling_law.md`); explicit-argv axis is not A/B-comparable to the 7-glob baseline p95 |

## Golden contract

`golden_checksums.txt` in this directory is the machine-checkable checksum of stdout for `analyze_self_gate`. No budget improvement counts unless the stdout sha256, exit code 0, and empty stderr all match on the same 177-file set.

## Emergency rollback

If a same-host rerun breaches the variance envelope after a change, stop optimizing and compare `fingerprint.json` and `tuning.json` between the offending run and the last green run-id directory. If they match, treat the regression as the change's fault and revert to the prior committed code state; do not relax the budget without a written reason.
