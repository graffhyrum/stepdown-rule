# I/O PROFILE — `analyze_self_gate`

Run ID `20261224T204439Z` · Phase 5 (PROFILE — file discovery, reads, syscalls) · measurement only.
Machine-readable data: `io.json`. Citations use artifacts from this directory plus `/tmp/opencode/perf/io/` (raw strace logs, not committed).

## Exact commands

Warmup first, then independent I/O measurements (one sampler at a time):

```shell
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
/usr/bin/time -v bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
strace -c -f -o /tmp/opencode/perf/io/strace_c.txt bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
strace -f -T -e trace=read,pread64,openat,getdents64,statx,newfstatat,fstat -o /tmp/opencode/perf/io/syscalls.txt bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
strace -f -tt -T -e trace=futex,read,pread64,openat,getdents64,fstat,statx,madvise,epoll_pwait2,close,access -o /tmp/opencode/perf/io/syscalls_tt.txt bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

`strace` **was permitted** (own child processes under `kernel.yama.ptrace_scope=1`; no sudo, no kernel tuning). It inflates wall time from 0.31 s to 0.55 s and syscall durations because of ptrace stops; syscall counts and byte totals are reliable, durations are upper bounds.

All profiled commands: stdout sha256 `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980`, exit 0, empty stderr.

## Pass-3 spans vs independent measurement

| Stage | Pass-3 span (`span_summary.json`) | % of p95 (332.451 ms) | % of `pipeline.run` (114.407 ms) | Independent verification |
|---|---:|---:|---:|---|
| `resolve_files` | 11,463.4 µs (1 call) | **3.45%** | 10.02% | 241 `getdents64`, 277 `openat` on project `.ts` paths, 329 `fstat`, 15 `statx` (`strace_c.txt`, `syscalls.txt`) |
| `read_file` | 5,752.3 µs / 177 calls (p50 30.1 µs, p95 52.6 µs, max 71.9 µs) | **1.73%** | 5.03% | 177/177 project files opened and read; 670,739 bytes across 276 `read`/`pread64` calls (`io.json:file_read`) |
| Combined | **17.2157 ms** | **5.18%** | 15.05% | — |

### Discovery / metadata

- 177 self-gate `.ts` files, **493,695 B on disk** (1 file 32–64 KiB, 2 files 16–32 KiB, 9 files 8–16 KiB, 21 files 4–8 KiB, 144 files <4 KiB — `heap_summary.json:project_source_files`).
- `strace -c -f` totals: 750 `openat`, 329 `fstat`, 241 `getdents64`, 15 `statx`, 968 `read`, 148 `pread64`, 744 `close` (`io.json:file_read.strace_syscall_counts`).
- Under `strace -T`, metadata syscall durations sum to **3.727 ms** `getdents64` (241 calls; p50 12 µs, p95 35 µs, max 93 µs), 4.993 ms `openat` on project `.ts` paths (p50 13 µs, p95 26 µs), 3.701 ms `fstat` (p50 8 µs, p95 38 µs) — inflated by ptrace, consistent with the unperturbed 11.463 ms `resolve_files` span being metadata/directory-walk bound rather than data-transfer bound. Canonical `getdents64` sum is 3.727 ms from `io.json:file_discovery.traced_metadata_durations_ms.getdents64` and the raw parser output `/tmp/opencode/perf/io/io_analysis.json:metadata.getdents64.durUs.sum` (3727 µs), matching `hotspot_table.md:11`; an earlier 6.768 ms figure in this line was a stale parse and has been corrected.

### Reads / throughput

- Bytes read from the 177 project `.ts` files: **670,739 B** across 276 calls (`syscalls.txt` parsed with fd→path reconstruction; 177 unique files, `missing_sources: []`).
- Effective project-source read throughput against the pass-3 `read_file` cumulative span: **116.6 MB/s (111.2 MiB/s)**; using on-disk bytes only, **85.8 MB/s**. Both are 1–2 orders of magnitude below NVMe/page-cache bandwidth, confirming reads are not a bandwidth bottleneck.
- The single largest read in the process is **`node_modules/typescript/lib/typescript.js`: 9,127,832 B (~9.13 MB)**; total `node_modules` reads 9,930,737 B; total bytes read across all files/sources 22,000,071 B (`io.json:file_read`). Startup dependency reads are ~15× larger than the 177 project files, but are page-cache hits (below).

## Disk I/O vs page cache

Clean `/usr/bin/time -v` (`io.json:disk_vs_cache.clean_time_v`, source `/tmp/opencode/perf/io/clean.time.txt`):

| Metric | Value |
|---|---:|
| Major (requiring I/O) page faults | **0** |
| File system inputs / outputs | **0 / 0** |
| Minor page faults | 42,998 |
| Wall / user / system | 0.31 s / 0.73 s / 0.09 s (265% CPU) |
| Peak RSS | 197,720 KiB (193.09 MiB) |

Zero major faults and zero block inputs prove **all 177 project files and the ~9.13 MB `typescript.js` came from warm page cache**. The exception in heap-sampler runs (`File system inputs: 48–56` sectors ≈ 24–28 KiB) is profiler artifact output, not workload disk I/O.

## Verdict — is I/O a p95 contributor?

| Question | Verdict | Evidence |
|---|---|---|
| Is disk bandwidth a p95 contributor? | **No — negligible** | 0 major faults, 0 FS inputs, 0.67 MB project source at 116.6 MB/s from page cache (`io.json`, `clean.time.txt`) |
| Is filesystem metadata a p95 contributor? | **Minor** | `resolve_files` 11.463 ms = 3.45% of p95; 241 `getdents64` + 277 `openat` + 329 `fstat` (`strace_c.txt`, `span_summary.json`). Not a top hotspot; does not explain the 332 ms p95 or the 65.6% non-pipeline gap |
| Are per-file reads a p95 contributor? | **Minor** | `read_file` 5.752 ms = 1.73% of p95, p95 52.6 µs/file (`span_summary.json`) |
| Does large startup file I/O explain startup? | **No — it is CPU, not I/O** | 9.13 MB `typescript.js` read from page cache; pass-4 attributes 30.3% CPU to `typescript_parser_ast` and 18.5% to `typescript_module_init` (`CPU_PROFILE.md`, `cpu_ranked.json`) |

Hypothesis ledger entries:
- `disk_read_slowdown` → **rejects** (0 major faults, 0 FS inputs, ~117 MB/s effective cached throughput).
- `small_file_metadata_pathology` → **rejects as primary** (177 files, 11.46 ms = 3.45% of p95; 241 `getdents64` calls).
- `startup_io_wait_explains_89ms_gap` → **rejects** (pass-4 CPU attribution + this I/O evidence; see `OFF_CPU.md` for direct off-CPU measurements).

## Regeneration

Re-run the commands above from `/home/graff/projects/stepdown-rule` with warm cache. Helper parsers live outside the repo at `/tmp/opencode/perf/parse_syscalls.ts`, `/tmp/opencode/perf/analyze_timeline.ts`, and `/tmp/opencode/perf/build_io_summary.ts`.
