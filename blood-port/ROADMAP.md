# Hillclimb roadmap: remaining gaps toward full drop-in parity

Sections 1–4 below are now implemented with **91/91 differential parity checks** against the
published TypeScript CLI: `parity.mjs` (29/29 + 0/0 + fail-closed), `parity-cli.mjs` (22/22),
`parity-fix.mjs` (25/25), and `parity-support.mjs` (15/15). The section text remains as the
contract reference derived from the TypeScript sources at `74f899b`.

**Remaining gaps to hillclimb:**

1. **Library interoperability and distribution**: the published package exports `analyzeFiles`,
   fix helpers, config types, and `registerDefaultRules()` for Node 26 and Bun (`src/index.ts`,
   `dist/`). A native Blood binary needs a C-ABI/dylib or N-API shim plus an OS/arch packaging and
   update strategy before it can replace the library contract.
2. **Exact TypeScript printer and minimatch**: `repair.blood` uses source-slice emission plus
   canonicalizations that are exact on all 23 fixtures, not a full `ts.createPrinter`; glob
   ignores cover `**`, `*`, `?`, and `matchBase` but not full minimatch extglobs/character classes.
3. **Error-message and parse-fidelity edges**: invalid `.stepdownrc.json` detail text, broken-symlink
   `parse_error` detail, exact ECMA-262 `val_f64_to_str`, malformed-TS partial AST in analyze mode,
   `--help`/`--version`/unknown-option text, anonymous-arrow and class-method nested extraction,
   non-computed member identifiers in nested analysis, and parse-error taxonomy in fix mode.
4. **Untested doctor maintenance modes**: `undo`, `gc`, `capabilities`, `health`, `ls`, and `explain`
   follow the TypeScript implementations but are not covered by the 15-case parity matrix.
5. **Upstream frontend sync**: 8,878 LoC of `anomalyco/psychoscript` are vendored with local patches;
   choose a sync/fork strategy rather than carrying an unversioned snapshot.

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
