# CLI contract parity status and remaining drop-in considerations

Sections 1–4 below are implemented with **193/193 differential parity checks** against the
published TypeScript CLI across nine harnesses: `detect.mjs`, `cli-parity.mjs`, `fix-parity.mjs`,
`support-parity.mjs`, `bin-parity.mjs`, `edge-parity.mjs`, `doctor-parity.mjs`,
`printer-parity.mjs`, and `glob-parity.mjs`. This includes full minimatch extglobs/character
classes, ECMA-262 `val_f64_to_str`, `--help`/`--version`/usage text, numeric computed keys,
nested member pins, 50 generated printer-corpus files, and doctor maintenance modes. The section
text remains as the contract reference derived from the TypeScript sources at `74f899b`.

**Remaining drop-in release considerations (not functional CLI gaps):**

1. **Library exports**: `src/index.ts` exports `analyzeFiles`, fix helpers, config types, and
   `registerDefaultRules()`. A local audit of all consuming repos found zero library imports; every
   consumer invokes the CLI. Published `main`/`types` can stay on TypeScript while `bin` switches
   to the native launcher via `DISTRIBUTION.md`.
2. **Platform artifacts**: Blood 0.0.22 compiles through Clang 16+ for Linux x86-64-v3, Linux
   arm64, and macOS 15+ arm64. Release packaging needs prebuilt binaries per platform or an
   install-time Blood toolchain, plus a rollback path.
3. **Frontend sync**: `UPSTREAM.md` pins `anomalyco/psychoscript` at
   `430022e57b26604c9ea329e3c05abd0f8b3e83ba` and `sync-upstream.mjs` verifies the single local
   patch (`ts_strip_params` parameter-property erasure); upgrades must re-apply that patch.

## 1. Fixer and topological reorder

- **Contract**: `src/engine/fixer/files.ts`, `src/engine/fixer/pipeline.ts`,
  `src/engine/graph/algorithms.ts` (topological sort + cycle handling), `src/cli.ts fix` (including
  `--dry-run` via `src/cli/dry-run.ts`).
- **Work**: emit rewrite spans from `AstArena` statements, reorder module-scope declarations by
  dependency order, move nested function declarations after body logic, preserve comments/formatting
  and byte offsets, and honor circular dependencies without infinite loops.
- **Change counts**: `src/engine/graph/change-summary.ts` and
  `src/services/config/schema/agents.ts` define `changes: { functionsReordered: number,
  statementsMoved: number }`. Compute both from before/after AST order, not from text diff lines.
  Format via `src/cli/io/change-format.ts`.

## 2. Circular-dependency warnings and count output

- **Contract**: `AnalysisResult.circularDependencies`, `-v/--verbose` human warnings,
  `AgentsAnalyzeSummarySchema.circularDependencies` (`src/services/config/schema/agents.ts`),
  `--include-graph` dependencyGraph in `agents analyze`.
- **Work**: expose cycle pairs/groups from the call graph (current port filters cycle pairs only to
  suppress false stepdown findings) and render the warning text plus counts.

## 3. Config discovery (`.stepdownrc.json`)

- **Contract**: `src/services/config/schema/project.ts` (`ConfigSchema`: `ignore: string[]`,
  `json: boolean`, `enabledRuleIds?: string[]`), `--config <file>` default `.stepdownrc.json`,
  CLI flags override file values; `CONFIG_ERROR` maps to exit 4.
- **Work**: parse and validate config at the CLI boundary, apply ignore globs and rule subset
  (`--rules stepdown,nested`), and reject malformed JSON/schema fail-closed.

## 4. Scoped-input and report flags

- **Contract**: `src/cli/options/scan.ts` and `src/file-contract/contract-options/files.ts`:
  `--files <path>` (repeatable), `--files-from <path>` (or `-` for stdin),
  `--renames-from <path>` (`from<TAB>to`), `--report json`; glob pattern discovery and
  `--ignore`.
- **Work**: implement path normalization and scoped file selection in Blood, plus the structured
  JSON report shape used by `analyze`/`agents analyze`.

## 5. Baseline carry (`.quality/stepdown-rule-baseline.json`)

- **Contract**: `src/file-contract/baseline/io.ts` and `model.ts`,
  `src/file-contract/contract-options/report.ts`: default path
  `.quality/stepdown-rule-baseline.json`, `{ version, files: { [key]: count } }`, no UTF-8 BOM,
  invalid JSON/shape/version rejected as `UsageError`, `--baseline <path>`,
  `--update-baseline` (shrink counts after a clean run), `--seed` (create from full scan).
- **Work**: read, validate, compare per-file allowed counts, apply rename pairs, and write only
  when changed.

## 6. `agents` output

- **Contract**: `src/cli/agents.ts` and `src/services/config/schema/envelopes.ts`: stable single
  JSON envelope on stdout with `schemaVersion`, `command`, `ok`, `exitCode`, `summary`
  (`{ files, violations, circularDependencies }` or `{ files, fixed, failed }`), `results`,
  `errors`; `agents analyze` and `agents fix` plus `agents rules|schemas`.
- **Work**: emit exact envelope schemas and keep stdout machine-parseable (diagnostics to stderr).

## 7. `doctor` and `doctor --fix`

- **Contract**: `src/doctor/` (`detectors.ts`, `fixers.ts`, `handler.ts`, `modes/`), options
  `--fix`, `--dry-run`, `--json`, `--robot`, `--capabilities`, `--health`, `--robot-docs`, `--ls`,
  `--gc`, `--undo <run>`, `--explain <id>`, `--only`, `--quick`, `--online`, `--since <run>`,
  `--robot-triage`.
- **Work**: decide whether doctor stays in the TS wrapper or is ported; if ported, preserve
  backup-aware `mutate()` chokepoint, run ledger, and capability reflection.

## 8. Exit-code semantics

- **Contract**: `src/engine/rules/shared/exit-codes.ts` and
  `src/cli/io/output/exit.ts`: `0` success, `1` violations or fix errors, `2` usage,
  `3` no files, `4` config error, `5` internal error.
- **Work**: replace the current `0 | 1` (clean / parse error) with the full error taxonomy,
  including distinguishing parse errors from violation findings.

## 9. Exact ECMA-262 `val_f64_to_str`

- **Contract**: JavaScript number-to-string for numeric computed property keys
  (`pe_bigint_key` / property key normalization in the vendored frontend).
- **Work**: `src/shims.blood` currently approximates `val_f64_to_str` with `std.text.show`.
  Implement exact ECMA-262 shortest-round-trip decimal formatting so computed numeric keys match
  JS semantics (does not affect current stepdown/nested positions, but blocks full frontend parity).

## 10. Upstream frontend sync strategy

- **Contract**: vendored `anomalyco/psychoscript` (MIT) files under `src/`: `typescript.blood`,
  `lexer.blood`, `expr.blood`, `stmt.blood`, `diagnostic.blood` (8,878 LoC).
- **Work**: record the exact upstream commit/tag vendored, isolate our three local patch sets
  (parameter-property erasure, fail-closed `stepdown_findings`, BigInt shims) as a replayable
  patch series or upstream PRs, and add a sync check that replays them onto a newer frontend
  tree. `blood/pkg/tree_sitter` remains an alternative if a TypeScript `.bstb` v2 grammar table
  is generated.

## 11. Native binary packaging and distribution for Node 26 / Bun consumers

- **Contract**: `package.json` publishes the TypeScript CLI/library and `dist/` via
  `prepublishOnly`; `.github/workflows/publish.yml` builds with Bun canary + Node 26 and
  `npm publish --provenance --access public` on `v*` tags.
- **Work**: decide packaging boundary (optional native binary shipped per platform via npm
  optionalDependencies vs external download), reproducible Blood toolchain pin
  (`v0.0.22` here), target matrix (linux/darwin x64+arm64), checksums, and a `< 1 ms` fallback
  to `src/cli.ts` when the native binary is unavailable.

## Suggested sequence

1. Exit codes (8) + scoped flags (4) + config (3): makes the binary usable on real invocations.
2. Baseline (5) + `agents` envelope (6) + circular reporting (2): closes the analyze contract.
3. Fixer + change counts (1): the largest single piece; needs AST rewrite spans and cycle safety.
4. `doctor` (7), `val_f64_to_str` (9), upstream sync (10), packaging (11): release hardening.

Verification for each step: `bun blood-port/parity.mjs` plus `env -u NO_COLOR TERM=xterm-256color
bun run vet --quiet`; harness and long measurement tables are in
[docs/bakeoffs/stepdown-oxlint-blood-tracer.md](../docs/bakeoffs/stepdown-oxlint-blood-tracer.md).
