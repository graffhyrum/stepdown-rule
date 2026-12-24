# INSTRUMENT — analyze_self_gate

Run ID: `20261224T204439Z`
Phase: 4 (INSTRUMENT) of `profiling-software-performance`. Measurement plumbing only; no optimization and no production behavior change.

## Env flag and gating

`STEPDOWN_PROFILE=1` activates instrumentation. When unset or any other value, `profiling/preload.ts` is a no-op: it does not import `bun:test`, the sink, or any wrapper, and writes no files. No file under `src/`, `quality-gate/`, `git-hooks/`, `mutation-testing/`, `distribution/`, `tests/`, or `test-support/` was modified or added, so the 177-file self-gate set and golden stdout remain unchanged.

## Profiling-only source modules

All instrumentation code lives outside the seven self-gate roots and outside `package.json` `"files"` (not shipped):

| Path | Role |
|---|---|
| `profiling/preload.ts` | Bun `--preload` entry; gated on `STEPDOWN_PROFILE === "1"` |
| `profiling/install.ts` | Captures original module exports, then wraps them via `bun:test` `mock.module` live bindings |
| `profiling/profile-sink.ts` | Monotonic `Bun.nanoseconds()` spans, percentile summary, JSONL + Chrome `traceEvents` writers at process `exit` |
| `profiling/sentinels-io.ts` | `_profile_resolve_files`, `_profile_read_file`, `_profile_parse_content` no-op sentinels + black-box sink |
| `profiling/sentinels-analysis.ts` | `_profile_build_rule_context`, `_profile_rule_analyze`, `_profile_detect_circular_dependencies`, `_profile_pipeline_run` no-op sentinels |

Sentinel frames live in a separate module and mutate a module-level black-box value via `Bun.nanoseconds()` to discourage JSC inlining; each sentinel is called at the start of a `_profile_span_<stage>` wrapper that remains on the stack for the entire stage, giving CPU samplers a named frame per logical stage.

## Deterministic spans

| Span | Capture point | Expected count |
|---|---|---:|
| `pipeline.run` | wrapper around `Pipeline.run` in `src/engine/pipeline.ts` | 1 |
| `resolve_files` | subclass override of `FileService.resolveFiles` | 1 |
| `read_file` | subclass override of `FileService.readFile` (called by inherited `parseFile`) | 177 |
| `parse_content` | wrapper around `parseContent` in `src/services/file-service-common.ts` | 177 |
| `build_rule_context` | boundary span from `extractFunctions` entry to `callGraphToDependencyMap` exit — the three calls that constitute `buildRuleContext` in `src/engine/analyzer.ts` | 177 |
| `rule.analyze:stepdown` | wrapper around `stepdownRule.analyze` | 177 |
| `rule.analyze:nested` | wrapper around `nestedRule.analyze` | 177 |
| `detect_circular_dependencies` | wrapper around `detectCircularDependencies` in `src/engine/graph/algorithms.ts` | 354 (177 from `analyzer.ts` + 177 from `stepdown/violation-detector.ts`) |

`build_rule_context` is not directly mockable as an internal call inside `analyzeWithRules`, so its span is derived from exact entry/exit of its constituent exported calls; counts confirm 1:1 pairing with the 177 files. Spans are nested (`pipeline.run` encloses the others; `detect_circular_dependencies` called inside `rule.analyze:stepdown` is also counted), so `cumulative_us` across all rows is not wall time.

## Artifacts written

- `tests/artifacts/perf/20261224T204439Z/span_summary.json` — schema `span_name, count, p50_us, p95_us, cumulative_us, max_us`, sorted by cumulative time desc
- `tests/artifacts/perf/20261224T204439Z/trace_events.json` — Chrome `traceEvents` (`ph: "X"`, `ts`/`dur` in microseconds relative to sink init, 1241 events)
- `tests/artifacts/perf/20261224T204439Z/perf.profile.jsonl` — `perf.profile.run_start`, `perf.profile.span_summary` (8 rows), `perf.profile.hypothesis_evaluated`, `perf.profile.run_complete`

Optional `STEPDOWN_PROFILE_DIR` overrides the output directory.

## Exact reproduction command

From `/home/graff/projects/stepdown-rule`:

```shell
STEPDOWN_PROFILE=1 bun --preload ./profiling/preload.ts src/cli.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

Bun requires the `./` prefix on `--preload` for relative paths; `--preload profiling/preload.ts` fails with `preload not found`.

## Span summary (final instrumented run)

| Span | Count | p50_us | p95_us | cumulative_us | max_us |
|---|---:|---:|---:|---:|---:|
| `pipeline.run` | 1 | 114407.1 | 114407.1 | 114407.1 | 114407.1 |
| `parse_content` | 177 | 186.2 | 1617.8 | 78987.5 | 5627.7 |
| `build_rule_context` | 177 | 38.3 | 339.5 | 14154.3 | 1061.5 |
| `rule.analyze:nested` | 177 | 23.8 | 280.6 | 11925.5 | 2356.6 |
| `resolve_files` | 1 | 11463.4 | 11463.4 | 11463.4 | 11463.4 |
| `read_file` | 177 | 30.1 | 52.6 | 5752.3 | 71.9 |
| `rule.analyze:stepdown` | 177 | 4.6 | 21.4 | 1515.1 | 238.5 |
| `detect_circular_dependencies` | 354 | 0.9 | 5.4 | 591.5 | 38.4 |

Recorded hypothesis row: `parse_content_exceeds_50pct_of_pipeline_run` → `supports` (78987.5us / 114407.1us = 69%). This is a single-run Phase-4 span observation, not a Phase-6 hotspot verdict; samplers run in Phase 5.

## Verification

| Check | Without `STEPDOWN_PROFILE=1` | With `STEPDOWN_PROFILE=1` |
|---|---|---|
| stdout sha256 | `c1d3851a840f105a36621b1447ba5b08431a6df4766235b12581b5d7aae0b980` (44 bytes) | same |
| exit code | 0 | 0 |
| stderr | empty (`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`) | same |

- `env -u NO_COLOR TERM=xterm-256color bun run vet --quiet`: PASS (all 9 steps, exit 0).
- `env -u NO_COLOR bun test`: PASS (460 pass, 0 fail). Plain `bun test` in a shell with ambient `NO_COLOR=1` fails one pre-existing color assertion in `tests/vet-cli-style.test.ts` (unrelated to instrumentation).
- `bun lint --type-aware`, `bun check profiling/*.ts`, `bun fmt --no-script --check profiling`: PASS.

## Issues noted in instrumentation scope

1. `detect_circular_dependencies` executes twice per file (354 calls): once inside `stepdown/violation-detector.ts` and once in `analyzer.ts:violationsToAnalysisResult`. It is cheap (591.5us cumulative), but the duplicate call is now measured.
2. `trace_events.json` timestamps start at sink initialization in the preload; the first `resolve_files` event begins ~90ms later, exposing module import/startup time that spans do not yet cover. Phase 5 samplers should attribute that gap.
3. `--preload` relative paths require `./` under Bun 1.5.1 (documented above).
