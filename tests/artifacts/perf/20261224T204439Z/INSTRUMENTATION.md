# INSTRUMENT — analyze_self_gate

Run ID: `20261224T204439Z`
Phase: 4 (INSTRUMENT) of `profiling-software-performance`. The numeric capture below is archived from this run; the current profiler now uses explicit dependency injection and should be rerun before relying on its measurements.

## Env flag and gating

`STEPDOWN_PROFILE=1` activates the profiling runner. Without it, `profiling/runner.ts` exits with an explanation and writes no files. The runner composes the existing CLI with the real `FileService`, analyzer, and rules plus an injected observer; it does not replace module exports. The normal CLI composition keeps its real defaults.

Each run uses its UTC start timestamp as the run ID and writes under `tests/artifacts/perf/<run-id>` by default. Set `STEPDOWN_PROFILE_DIR` to choose another output directory.

## Profiling-only source modules

The runner and sink live outside the package payload. The small observer port is part of `src/`, but default CLI wiring does not create one, so ordinary execution has no profiling output or observer callbacks:

| Path | Role |
|---|---|
| `profiling/runner.ts` | CLI entry; composes the normal program with profiling dependencies |
| `profiling/install.ts` | Provides an `ExecutionObserver` and constructs the real `FileService` with it |
| `profiling/profile-sink.ts` | Monotonic `Bun.nanoseconds()` spans, percentile summary, JSONL + Chrome `traceEvents` writers; `runner.ts` awaits the final flush |
| `src/services/instrumentation.ts` | Typed observer port; execution components report spans only when one is injected |

The legacy `profiling/preload.ts` rejects `--preload` use so profiling cannot silently run without the injected dependencies.

## Deterministic spans

| Span | Capture point | Expected count |
|---|---|---:|
| `pipeline.run` | injected observer around `Pipeline.run` in `src/engine/pipeline.ts` | 1 |
| `resolve_files` | injected observer in the real `FileService.resolveFiles` | 1 |
| `read_file` | injected observer in the real `FileService.readFile` | 177 |
| `parse_content` | injected observer in the real `FileService.parseContent` | 177 |
| `build_rule_context` | injected observer around `buildRuleContext` in `src/engine/analyzer.ts` | 177 |
| `rule.analyze:stepdown` | injected observer around the real rule call in `src/engine/analyzer.ts` | 177 |
| `rule.analyze:nested` | injected observer around the real rule call in `src/engine/analyzer.ts` | 177 |
| `detect_circular_dependencies` | injected observer around both real call sites in `analyzer.ts` and `stepdown/violation-detector.ts` | 354 |

`build_rule_context` is timed directly through the observer passed into the analyzer. Spans are nested (`pipeline.run` encloses the others; `detect_circular_dependencies` called inside `rule.analyze:stepdown` is also counted), so `cumulative_us` across all rows is not wall time.

## Artifacts written

- `tests/artifacts/perf/20261224T204439Z/span_summary.json` — schema `span_name, count, p50_us, p95_us, cumulative_us, max_us`, sorted by cumulative time desc
- `tests/artifacts/perf/20261224T204439Z/trace_events.json` — Chrome `traceEvents` (`ph: "X"`, `ts`/`dur` in microseconds relative to sink init, 1241 events)
- `tests/artifacts/perf/20261224T204439Z/perf.profile.jsonl` — `perf.profile.run_start`, `perf.profile.span_summary` (8 rows), `perf.profile.hypothesis_evaluated`, `perf.profile.run_complete`

Optional `STEPDOWN_PROFILE_DIR` overrides the output directory.

## Exact reproduction command

From `/home/graff/projects/stepdown-rule`:

```shell
STEPDOWN_PROFILE=1 bun profiling/runner.ts analyze "src/**/*.ts" "quality-gate/**/*.ts" "git-hooks/**/*.ts" "mutation-testing/**/*.ts" "distribution/**/*.ts" "tests/**/*.ts" "test-support/**/*.ts"
```

This invokes the same CLI program directly, allowing the profile dependencies to be passed at the composition root without patching module exports.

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
