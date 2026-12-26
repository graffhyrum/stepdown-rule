# @graffhyrum/stepdown-rule

## 1.1.2

### Patch Changes

- Fixed `doctor undo` to report an error when the requested run does not exist.

## 1.1.1

### Patch Changes

- dc85dc6: Deepen `src/file-contract/` (22→16 files), move reporter ownership into `src/cli`, and consolidate `src/doctor/` around a single `FileService` (7→5 children). Trim `quality-gate/` and split doctor tests by subject.
- af58aae: Document how to cut a version with changesets and publish the package to npm.

## 1.1.0

### Minor Changes

- d84a7f2: Report fix results as a breakdown of functions reordered and statements moved, with a human-readable summary in both human and agents output.
- 31af18e: Detect module-scope callers, such as an `if (import.meta.main)` entry block, that call functions declared above them, and report them as stepdown violations.
- bc55cc4: Rewrite the README around published-package installation, CLI usage, configuration, exit codes, and library entry.

### Patch Changes

- 1c499c2: Simplify CLI detection of the doctor argument when validating file-scoped flags.
- 2b6dcfe: Simplify doctor mode handling by extracting the shared diagnosis and lock flows into a support module.
- 6c53d31: Replace oxfmt with bun fmt for source formatting and drop the now-unused oxlint dependencies.
- ea3b71a: Rename the shared human reporter module to `reporters` and update its imports.

## 1.0.1

### Patch Changes

- 7be3625: Stop bundling dependencies into dist; package size drops from 19 MB.

## 1.0.0

### Major Changes

- Graduate the standalone `@graffhyrum/stepdown-rule` package to 1.0.0.
- `bun run vet` is a check-only 10-step gate: `bun fmt`, `bun audit`, `bun check`, `bun lint --type-aware`, `AGENT=1 bun test --coverage`, this repo's `stepdown-rule` CLI in analyze mode, `rule-validator`, `crap4ts`, `deslop-please-ts`, and `mutate4ts`. The gate does not rewrite source.
- npm publishes from `.github/workflows/publish.yml` on `v*` tags and `workflow_dispatch` with Trusted Publishing (OIDC). There is no `NPM_TOKEN` secret.
- Changesets are configured for the public npm registry (`"access": "public"`).

### Patch Changes

- Release workflow: add `workflow_dispatch` for manual runs, document the release process, and disable local tag signing. See commit e4c9f46.
- README: overhaul for first-screen clarity and leaner structure; address CodeRabbit review findings. See commits ab66c7f, bc192fe.
- Docs: de-slopify README and AGENTS prose; add GitHub OG share image (1280x640); de-slopify src comments.

## 0.6.0

### Minor Changes

- 37c3df2: Implement the file-scoped quality gate contract for stepdown-rule, including path selection, baseline shrink-only updates, and shared JSON reports.

## 0.5.0

### Minor Changes

- ed2611e: Add `stepdown-rule doctor`: diagnoses the install and local state. `--fix` applies the repairs and records each run under `.doctor/`.

## 0.4.7

### Patch Changes

- 2137b4c: Packaging for release tarballs: `files` now ships the `src` bin targets and excludes test files, compiled release binaries, and local tool data; rule-validator declares its direct `minimatch` dependency.
- 9f88f5c: fix(deps): upgrade glob to ^14.0.4 and minimatch to ^11.0.5 to resolve GHSA-3g3m-2fjr-6pw4 and GHSA-g3hv-75wg-m249.

## 0.4.6

### Patch Changes

- f85c012: Nested-block rule no longer moves a `const`/`let` arrow or function-expression helper that logic reads, directly or through other helpers, in any way: a call, an alias such as `const fn = helper`, an argument, or an object or array literal. This removes a false positive and stops `fix` from placing such helpers after `return`, where they are never initialized (TDZ error). A statement that declares several helpers at once is also no longer moved.
- 3545109: Format generated JSON schemas with tabs and a trailing newline so `bun run build` no longer dirties `stepdown-schema.json`.

## 0.4.5

### Patch Changes

- dea3b6a: Refactor AST visitor typing: CategorizedNodes now holds ts.Statement arrays, removing casts in reconstructStatements; add coverage for function-expression nested reorder.

## 0.4.4

### Patch Changes

- 0cd0836: Refactor CLI command execution: unify analyze/fix preflight (config + file resolution) into shared prepareAnalyze/prepareFix helpers used by both human and agents handlers.

## 0.4.3

### Patch Changes

- 179d87b: Declare `rule-validator` and `crap4ts` as dev dependencies instead of relying on locally linked/vendored files; update `custom-hooks` to use the installed `rule-validator` binary.

## 0.4.2

### Patch Changes

- Docs: note private-package changeset config and beads sync practice.

## 0.4.1

### Patch Changes

- 5eca7cf: Refactor: collapse dual analysis/fix paths, unify reporter, extract function extraction, share file-service path logic, and fix IDE rootDir config.

## 0.4.0

### Minor Changes

- 0f067e6: Unify the fix path: `fixFiles` takes an options object, Config drops the unused `fix` flag (Pipeline `mode` is the switch), and `fixFileWithRules` lives in `rule-fix` so Pipeline no longer cycles with the fixer facades. `fixParsedFile` is deprecated.
- 5e1ce64: Make the vet-stop gate work for both Cursor and Grok via shared ArkType hook schemas, dual block/followup output, and optional `STEPDOWN_VET_CMD`.

### Patch Changes

- 7505982: Extract shared `countFunctionMovements` into `function-movement` so fixer and rule-fix no longer duplicate reorder metrics.
- 5cde888: Separate config file I/O from JSON parse and schema validation so missing files still fall back to defaults without masking parse errors.
- 894db5a: Bump commander, TypeScript, oxfmt, @types/node, and @typescript/native-preview dependencies.
- 5eea5f5: Respect `.stepdownrc.json` ignore patterns: CLI no longer overrides config ignore with an empty default, and basename glob patterns (e.g. `*.test.ts`) now match files in subdirectories.

## 0.3.0

### Minor Changes

- 69a6958: GitHub Release multi-target minify compile + Pages install one-liners (install.sh / install.ps1).
- d22d0c0: Prefer download-inspect-run install path; pin Pages installers to release tags; document trust model and channels.
- a5ffee9: Extract analyze/fix Pipeline and rule detectors; add --format and --dry-run CLI options with reporter port and golden tests.

### Patch Changes

- 9f373e0: Fix Linux checkout by making AGENTS.md a regular file; drop CLAUDE.md symlink and sync-agents duplication.
- 602f33d: Document simplify-review remediations and unilateral bead-deferral process failure.
- 63dfc13: Register default rules in rule-fix-coverage tests so coverage runs see stepdown/nested.
- 4fc3f56: Commit SpecStory session history for agent effectiveness meta-analysis.
- 13906d8: Sync beads issues (restore deferred tickets, add typecheck scripts bead) and ignore write.lock/\*.tmp.
- ba6b5f0: Typecheck scripts and tests via tsconfig.check.json.
- 7b064c6: Cursor stop hook runs vet-stop and returns followup_message on failure instead of raw non-zero exit.
- 7f02283: Fix Windows FileService globs/ignores via posix path normalization and post-filter.
- dfc8c95: Windows-safe tooling: LF gitattributes, portable remove-buildinfo/sync-agents, bin→cli.js, Cursor stop→vet hook.

## 0.2.0

### Minor Changes

- fd9e08f: Add `agents` CLI subcommands (`analyze`, `fix`, `schema`) with a stable JSON envelope, semantic exit codes, and `--dry-run` fix preview. Harden human `analyze`/`fix` for automation (stderr diagnostics, exit codes, JSON fixes). Ship `SKILL.md` for agent workflows.
- af18a54: Refactor CLI to use CommanderJS subcommands (`analyze` and `fix`) instead of flat structure with `--fix` flag. This provides better organization and follows Git-style CLI conventions.
- 051d012: Add CLI --rules option for selective rule execution
- 046aa36: Update contributor and user docs to reflect Oxlint and Oxfmt commands and vet pipeline behavior.
- b66acc9: Add documentation for rule pipeline architecture and class diagram
- 7d52c44: Add nested function analysis feature

  - Detect nested function declarations that appear before logic statements within parent functions
  - Track parent-child function relationships via new `parentFunction` field in FunctionInfo
  - New NestedFunctionViolation type for reporting violations
  - Support both function declarations and arrow functions within parent scopes
  - Logic statements (non-function declarations) must precede nested function definitions

- 5bf9c51: Add CLAUDE.md with consolidated project guidance. Combines project conventions, architecture overview, CLI commands, and Beads workflow integration. Includes post-mortem documentation of the consolidation from separate AGENTS.md and CLAUDE.md files into a single source of truth.
- d208def: Refactor: extract ast-utils, async FileService, fixer helpers

  - Add ast-utils (isFunctionLike, getPosition, getPositionFromOffset) shared by analyzer and fixer
  - FileService.parseFile/readFile/writeFile now async (Bun.file), IFileService interface updated
  - Fixer: createUnfixedResult helper, async processAnalysisResult/fixFile
  - Config loader: fix schema import path, getFullConfigJsonSchema synchronous

- 2ce4751: Add referenced nested function detection

  - Skip violation reporting when nested function is referenced in parent function body
  - Add helper functions: isReferencedInFunctionBody, findFunctionNode, containsIdentifierExcludingNestedDeclaration
  - Update tests to verify no violations when nested functions are referenced in return statements or logic

- ab5c5a2: Remove unused `canBeFunctionDeclaration` field from `FunctionInfo` and 13 supporting functions that computed it. The field was never read by any consumer.
- 7cf7ebf: Implement rule pipeline architecture: ViolationRule interface, RuleContext, rule registry, StepdownRule and NestedRule implementations for pluggable analysis and fixing

### Patch Changes

- 34fee50: Close completed beads: rule pipeline epic and child tasks
- 51dcedb: Add beads task tracking workflow

  - Add .beads directory with configuration for task tracking
  - Add .gitattributes for consistent git behavior

- 2b735eb: Update lock files and configuration files
- 41f177c: Replace Biome with Oxlint and Oxfmt in project scripts and config for linting and formatting workflows.
- aa507bb: Update CLI output to display nested function violations

  - Add formatted output for nested function violations in analysis results
  - Include parent function location information in violation reports
  - Display violation count in summary output

- f532695: Remove "Landing the Plane" section from AGENTS.md documentation
- 5835251: Reorganize project documentation and remove placeholder files

  - Move PRD.md to docs/ directory for better organization
  - Remove placeholder index.ts file
  - Update README.md with installation and usage instructions

- c81cd6c: Add documentation step to Landing the Plane workflow in AGENTS.md
- 51dcedb: Update documentation

  - Add session completion protocol to AGENTS.md
  - Clarify config file as optional in README.md

- caa91d4: Fix circular dependency output duplicating closing node (e.g., `A → B → C → A → A` now correctly displays as `A → B → C → A`)
- 5f0da98: Fix CLI summary showing "Found 0 violations" when only circular dependencies exist. Now separately reports violations and circular dependencies.
- 47f8b61: Fix infinite loop in unified-modules tests caused by parseCode recursively calling itself instead of ts.createSourceFile
- 3d194a4: Improve fixer idempotency and reordering accuracy

  - Fixer now produces consistent output across multiple runs
  - Enhanced topological sorting for complex dependency chains
  - Better handling of mixed function types (declarations and arrow functions)
  - Files already compliant remain unchanged on subsequent fixes

- 96ba89d: Format stepdown-schema.json with consistent 2-space indentation
- 05b2c54: Format verbose option constructor for readability.
- 0b60479: Return default config when config file not found

  - Instead of throwing an error when config file is missing, return default config
  - This makes the config file truly optional as documented

- 34349d2: Add tests for rule pipeline architecture: registry, rule-context, stepdown/nested rules, and pipeline integration
- 70a78f3: Reformat code to comply with stepdown rule and improve readability. Functions are now properly ordered with callers above callees, and long parameter lists are wrapped for better readability across analyzer, ast-node-visitors, and fixer modules.
- c62d5df: Test suite consolidation

  - Remove analyzer-edge-cases, analyzer-specific-lines, fixer-error-cases (redundant)
  - Update analyzer, fixer, idempotency, nested-functions, analyzer-fixer-unified tests for refactored APIs

- 99304a5: Expand test coverage for nested functions and idempotency

  - Add comprehensive idempotency tests for fixer functionality
  - Verify fixer produces stable output across multiple runs
  - Test complex dependency chains and mixed function types
  - Update nested function test fixtures with improved coverage

- 12a1c58: Optimize test suite by eliminating unnecessary file I/O, parallelizing fixture loops, and extracting shared helpers
- e2ad4b1: Add comprehensive test coverage for unified modules (ast-graph-builder, graph-algorithms, ast-node-visitors)

  - Created tests/unified-modules.test.ts with 30 focused tests (492 LOC)
  - Achieved 100% function coverage for all three new modules
  - Tests cover:
    - Function name extraction from declarations and variable statements
    - Dependency graph building with automatic deduplication
    - Call graph construction and position tracking
    - Topological sorting with cycle detection and source-order preservation
    - Circular dependency identification and filtering
    - AST node categorization (imports/functions/exports/other) and reconstruction
    - Tree traversal and predicate-based node finding
  - All 92 tests pass (30 new + 62 existing)
  - Fixed biome linting violations in test code (removed non-null assertions, used type guards)
  - Reordered ast-graph-builder.ts functions to follow stepdown rule (high-level calls before low-level implementations)

- 99cac77: Add tooling configs: Cursor rules, Sisyphus workflow, Specstory history
