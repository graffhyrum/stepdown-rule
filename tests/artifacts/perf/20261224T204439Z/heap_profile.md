# HEAP PROFILE — `analyze_self_gate`

Run ID `20261224T204439Z` · Phase 5 (PROFILE — allocation / heap) · measurement only, no production code changes.
Host/toolchain: `fingerprint.json` (Ryzen 9 7950X, 60.9 GiB RAM, ext4 NVMe, Bun 1.5.1, warm cache). Kernel tuning **not applied** (`tuning.json`). Machine-readable data: `heap_summary.json`.

## Exact commands (warmup first)

```shell
bun src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
bun --heap-prof --heap-prof-dir=/tmp/opencode/perf/heap --heap-prof-interval=65536 src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
bun --heap-prof-md --heap-prof-dir=/tmp/opencode/perf/heap --heap-prof-interval=65536 src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

Bun 1.5.1 warns `Both --heap-prof and --heap-prof-md specified; using --heap-prof-md`, so the two flags were run separately. Raw snapshots stay in `/tmp/opencode/perf/heap/` and are **not committed** (12 MB `.heapprofile`, 34 MB `.md`):

- `/tmp/opencode/perf/heap/Heap.20261224.151323.3764286.0.001.heapprofile` (sha256 in `heap_summary.json:raw_artifacts_not_committed`)
- `/tmp/opencode/perf/heap/Heap.20261224.151313.3760263.0.001.md` (sha256 `dd4477fd1cfe9aff68d3063694592806ba72d1700c03ff1e4c4262f4e78a9ab8`)

Golden check for both profiled runs: stdout sha256 `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980`, exit 0, no stderr errors (only heap-profile notices).

## Snapshot totals

| Metric | Value | Source |
|---|---:|---|
| Total heap size | **26.3 MB (27,670,796 bytes)** | `--heap-prof-md` Summary; `.heapprofile` V8 self-size sum 27,670,347 B |
| Total objects | **174,107** | `--heap-prof-md` Summary (`.heapprofile` node_count 174,112 incl. root/synthetic) |
| Total edges | 687,303 (`.md`) / 657,609 (`.heapprofile`) | two separate snapshots |
| Unique types | 179 | `--heap-prof-md` Summary |
| GC roots | 2,286 | `--heap-prof-md` Summary |
| Allocation call-site stacks | **0** (`samples: []`, `trace_function_count: 0`) | `.heapprofile` meta |

**Critical sampler limitation:** Bun 1.5.1 `--heap-prof` / `--heap-prof-md` emits a *complete V8 heap graph snapshot*, not sampled allocation stacks. There are no `samples` or `trace_function_infos`, so bytes-allocated-per-function cannot be read directly. Attribution below uses retained-object classification plus pass-3 spans and pass-4 CPU evidence.

## Top types by retained size

From `heap_summary.json:top_types_by_retained_size` (`--heap-prof-md` "Top 50 Types by Retained Size"). Retained sizes overlap (one `Structure` dominates all instances of a shape), so they do not sum to total heap; only self sizes sum to 26.3 MB.

| Rank | Type | Count | Self Size | Retained Size |
|---:|---|---:|---:|---:|
| 1 | `Structure` | 19,274 | 2.3 MB | **46.7 MB** |
| 2 | `<root>` | 1 | 0 B | 26.3 MB |
| 3 | `Function` | 35,702 | 1.5 MB | 8.9 MB |
| 4 | `string` | 25,557 | 3.5 MB | 8.7 MB |
| 5 | `FunctionCodeBlock` | 5,416 | 7.9 MB | 8.4 MB |
| 6 | `FunctionExecutable` | 20,181 | 2.4 MB | 7.9 MB |
| 7 | `Object` | 8,251 | 597.1 KB | 5.4 MB |
| 8 | `UnlinkedFunctionExecutable` | 20,709 | 1.8 MB | 3.2 MB |
| 9 | `UnlinkedFunctionCodeBlock` | 4,836 | 2.3 MB | 3.2 MB |
| 10 | `JSLexicalEnvironment` | 6,293 | 383.5 KB | 2.5 MB |
| 11 | `InternalScope` | 32 | 10.0 KB | 2.1 MB |
| 12 | `StructureRareData` | 1,889 | 177.0 KB | 2.1 MB |
| 13 | `GetterSetter` | 5,541 | 173.1 KB | 1.6 MB |
| 14 | `ModuleRecord` | 247 | 1.2 MB | 1.3 MB |
| 15 | `JSModuleEnvironment` | 247 | 62.0 KB | 964.8 KB |

Self-size by V8 node type (`heap_summary.json:self_size_by_v8_node_type`): `code` 15,923,590 B (**57.5%**), `string` 3,568,994 B (12.9%), `object` 3,040,815 B (11.0%), `object shape` 2,472,752 B (8.9%), `closure` 1,631,444 B (5.9%), `hidden` 920,288 B (3.3%), all others <0.5%.

## Allocation hot spots (attributed, not stack-sampled)

1. **V8 code / JIT + module-eval objects — 15.92 MB self `code` (57.5%), 19,274 `Structure` (46.7 MB retained), 35,702 `Function`, 5,416 `FunctionCodeBlock`, 20,181 `FunctionExecutable`.** The dominant retained heap is compiled JS code and shapes from importing/evaluating `node_modules/typescript/lib/typescript.js` (~9.13 MB read on startup, `io.json`) and CLI/ArkType modules. This aligns with pass-4 `typescript_module_init` 18.5% self CPU and `bun_runtime_native` 27.6%.
2. **ArkType generated schema code strings — 82 strings ≥4 KiB, 2,632,244 B (2.51 MiB, 9.5% of total heap self size).** Every one of the 82 large strings matches `Allows(data, ctx)` / `Apply(data, ctx)` generated code (largest 185,860 B, duplicated; next 123,154 B duplicated). This is a concrete, attributable allocation/retention hot spot from CLI startup schema compilation, independently supported by pass-4 `arktype_schema` 13.4% self CPU (`CPU_PROFILE.md`, `cpu_ranked.json`).
3. **177-file TypeScript AST parse — short-lived objects, no large retained strings.** The 177 project source files total only **493,695 B** (`heap_summary.json:project_source_files`) and do not appear among the 82 large strings. Pass-3 `parse_content` is **78,987.5 µs** cumulative (69.0% of `pipeline.run`, `span_summary.json`) and pass-4 `typescript_parser_ast` is **30.3%** of all CPU (`CPU_PROFILE.md`), so the parser allocates heavily per file but those AST nodes and source strings are largely transient at snapshot time. Peak RSS 189.29 MiB (`BASELINE.md`) exceeds the 26.3 MB JS heap snapshot by ~163 MiB — Bun VM/native/JIT arenas and transient parse allocations account for the difference.

## Sampler overhead

| Run | Wall | CPU | Peak RSS | Minor faults |
|---|---:|---:|---:|---:|
| `--heap-prof` (sampled) | 0.76 s (2.3× clean) | 273% | 209.2 MiB (214,172 KiB) | 69,082 |
| `--heap-prof-md` (full graph) | 1.20 s (3.6× clean) | 179% | 481.2 MiB (492,724 KiB) | 146,044 |
| Clean `analyze_self_gate` p95 | 332.451 ms | 261% | 189.29 MiB | — |

Heap totals are therefore from a perturbed run; they describe retained composition, not an unperturbed allocation rate.

## Verdict on p95 contribution

| Axis | Finding | p95 contributor? |
|---|---|---|
| Retained JS heap / code shapes | 26.3 MB, dominated by TS module init + JIT code (57.5% self `code`) | **Indirect / supporting**: correlates with the 65.6% (~218 ms) non-pipeline startup wall time (`CPU_PROFILE.md`), not a distinct allocation bottleneck |
| ArkType generated strings | 2.51 MiB (9.5% heap), 82 strings ≥4 KiB | **Secondary startup contributor**: 13.4% startup CPU + measurable retained strings |
| `parse_content` AST churn | 78,987.5 µs span (69% of pipeline), 30.3% CPU, no large retained strings | **Primary pipeline contributor via CPU/GC pressure**, not via retained heap; allocation stacks unavailable to size its allocation rate |

## Regeneration

Re-run the three commands above from `/home/graff/projects/stepdown-rule` with warm cache. To re-summarize the raw snapshots into `heap_summary.json`, run the parser logic in `/tmp/opencode/perf/analyze_heap.ts` and `/tmp/opencode/perf/build_heap_summary.ts` (helper scripts live outside the repo).
