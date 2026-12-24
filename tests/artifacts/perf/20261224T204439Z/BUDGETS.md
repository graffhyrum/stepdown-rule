# Performance Budgets

Baseline performance contract for `@graffhyrum/stepdown-rule`. Updated when a measured improvement earns a tighter budget — never relaxed without a written reason. Phase 1/2 artifact for run `20261224T204439Z`; values remain provisional until the Phase 3 ≥ 20-run baseline confirms them on the same fingerprint.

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

| Surface | Phase-1 provisional calibration | Budget | Notes |
|---|---:|---:|---|
| `analyze_self_gate` p95 wall-time (177 files) | 329.0 ms | **≤ 165 ms** | 12 warm calibration runs; 0.5× provisional p95, pending Phase 3 ≥ 20-run baseline |
| `analyze_self_gate` peak RSS (177 files) | 197.3 MiB (202024 KiB) | **≤ 100 MiB** | single `/usr/bin/time -v` calibration; 0.5× provisional peak RSS |
| `analyze_self_gate` golden stdout sha256 | `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` | identical | with exit code 0 and empty stderr; mandatory on every pass |
| Scaling axis N ∈ {1, 10, 50, 100, 177} | not measured | p95 monotonic in N | defined in `DEFINE.md`; measured in a later pass |

## Golden contract

`golden_checksums.txt` in this directory is the machine-checkable checksum of stdout for `analyze_self_gate`. No budget improvement counts unless the stdout sha256, exit code 0, and empty stderr all match on the same 177-file set.

## Emergency rollback

If a same-host rerun breaches the variance envelope after a change, stop optimizing and compare `fingerprint.json` and `tuning.json` between the offending run and the last green run-id directory. If they match, treat the regression as the change's fault and revert to the prior committed code state; do not relax the budget without a written reason.
