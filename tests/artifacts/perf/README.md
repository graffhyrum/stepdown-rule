# Performance artifacts

Each timestamped directory `<run-id>/` is one measurement run for `analyze_self_gate`. Never overwrite a prior run; add a new directory per round.

## Layout

```
tests/artifacts/perf/
├── README.md                      # this file
└── <run-id>/
    ├── DEFINE.md                  # scenario, metric, budget, golden, scope, variance, scaling axis
    ├── BUDGETS.md                 # performance contract for the run
    ├── fingerprint.json           # host, storage, OS, toolchain, build profile, isolation, cache state
    ├── tuning.json                # read-only kernel tuning state; "not applied" unless approved
    ├── golden_checksums.txt       # sha256 of golden stdout
    ├── BASELINE.md                # Phase 3
    ├── INSTRUMENTATION.md         # Phase 4 (profiling-only env flag, spans, sentinels, reproduction)
    ├── span_summary.json          # Phase 4
    ├── trace_events.json          # Phase 4 (Chrome traceEvents)
    ├── perf.profile.jsonl         # Phase 4 (structured perf.profile.* events)
    ├── hotspot_table.md           # Phase 6
    ├── scaling_law.md             # Phase 6
    └── hypothesis.md              # Phase 6
```

Run `20261224T204439Z` covers Phases 1–4 (DEFINE, ENVIRONMENT, BASELINE, INSTRUMENT). Its calibration numbers are a 12-run budget anchor, not a Phase 3 baseline.

## Profiling-only instrumentation

`profiling/` at the repository root holds measurement-only Bun preload modules gated behind `STEPDOWN_PROFILE=1`. They live outside the seven self-gate globs and outside `package.json` `"files"` (not shipped). They wrap the real pipeline via `bun:test` `mock.module` live bindings and emit `perf.profile.*` JSONL, `span_summary.json`, and `trace_events.json` into the active run directory; no production code is modified. See `20261224T204439Z/INSTRUMENTATION.md` for the exact reproduction command and stage attribution.

## Primary scenario

```shell
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

The command prints `\nFound 2 circular dependencies in 177 files\n` to stdout, exits 0, and writes nothing to stderr. Golden sha256:

```
c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980  golden.out
```

## Reproduction

From the repository root:

```shell
# Golden stdout checksum
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts" > golden.out
sha256sum golden.out
echo "exit=$?"

# Peak RSS
/usr/bin/time -v bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"

# Wall-time distribution (Phase 3 uses >= 20 runs)
hyperfine --warmup 3 --runs 20 --export-json baseline.json \
  --command-name analyze_self_gate \
  'bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts" > /dev/null'

# Host fingerprint fields (adapted from the profiling skill's env_fingerprint.sh)
lscpu
grep -E 'MemTotal|MemAvailable|SwapTotal' /proc/meminfo
findmnt -T "$(pwd)" -o SOURCE,FSTYPE,OPTIONS
uname -r
bun --version
bun --revision
node -v
bun node_modules/typescript/bin/tsc --version
git rev-parse HEAD
date -u '+%Y-%m-%dT%H:%M:%SZ'

# Read-only tuning state (no sudo)
cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor
cat /sys/devices/system/cpu/smt/active
cat /sys/devices/system/cpu/cpufreq/boost
cat /proc/sys/kernel/perf_event_paranoid
cat /proc/sys/kernel/kptr_restrict
cat /proc/sys/kernel/yama/ptrace_scope
cat /proc/sys/kernel/nmi_watchdog
cat /sys/kernel/mm/transparent_hugepage/enabled
```

Kernel tuning is not applied. Ask for explicit approval before running any `sudo sysctl`, `cpupower`, `taskset`, or `drop_caches` command.

## Secondary scaling axis

File counts 1, 10, 50, 100, 177 selected deterministically from the same 177-file set; see `DEFINE.md` for the selection rule and regeneration command.
