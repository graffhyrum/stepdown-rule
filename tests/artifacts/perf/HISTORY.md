# Performance History — analyze_self_gate

| Round | Date       | Change  | p95 Before | p95 After | Δ     | run-id              |
|------:|------------|---------|-----------:|----------:|------:|---------------------|
|    1  | 2026-12-24 | baseline |       n/a  | 332.451 ms|   —   | 20261224T204439Z    |

Notes for round 1: 30 warm samples (3 warmups), p50 316.371 ms, p99/max 335.681 ms, throughput 3.15 ops/sec, peak RSS 189.29 MiB (193832 KiB), process CPU avg 261%. Golden stdout sha256 `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` with exit 0 and empty stderr on all 130 measured samples. 5-rerun same-host p95 variance max drift 5.31% → noise. Budgets: p95 ≤ 165 ms, peak RSS ≤ 100 MiB. Host fingerprint: `20261224T204439Z/fingerprint.json`.
