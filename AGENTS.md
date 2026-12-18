# AGENTS.md

This file provides guidance to agents working on this repository.

## Project Overview

`@graffhyrum/stepdown-rule` is a standalone public npm package. It is a TypeScript AST analyzer and fixer that enforces the stepdown rule: callers appear above callees (high-level first, low-level last). It also detects nested function declarations that appear before logic within a scope.

The git repository is [graffhyrum/stepdown-rule](https://github.com/graffhyrum/stepdown-rule). It is not a workspace package. Dependencies are semver ranges from the public npm registry. There are no `workspace:*` specifiers.

## Project Conventions

- Each analysis (violation type) must have a fix implementation. Add a fixture in `src/violation-coverage.ts` and ensure the fix reduces violations.
- Use bun instead of node.
  - `npm run` > `bun run`
  - `npx` > `bunx`
- Package scripts are Bun and TypeScript. Do not add bash, sh, grep, xargs, or Python scripts.
- No barrel files. Import directly from source files.
  - Do not `import { foo } from "./index"` or `import { foo } from "./folder"`.
  - Do `import { foo } from "./folder/foo"`.
- Use Mermaid for diagrams.
- Do not fix unused functions or parameters with underscores; delete them.
- `bun run vet` checks the tree. It must not rewrite source. The stepdown step runs this repo's `src/cli.ts` in analyze mode, never `fix`.

## Commands

```shell
bun install --frozen-lockfile
bun test
bun test tests/fixer.test.ts
bun test --test-name-pattern "reorders"
bun run build
bun run dev
bun run typecheck
bun run fmt
bun lint --type-aware
bun run vet
bun run pre-commit
```

`bun run vet --help` prints the step list and exits 0. `bun run vet --quiet` runs the same steps and suppresses the per-step progress lines. The Cursor stop hook (`.cursor/hooks.json`) runs `bun run vet --quiet`.

`bun run vet` declares these 9 checks in `quality-gate/vet.ts`, the composition root. Formatting is a serial prepare step; the remaining checks run concurrently, with `crap4ts` after `test` (it reads `coverage/lcov.info`). Mutation testing runs ad hoc with `bun run mutate4ts`. The first failure aborts in-flight checks and skips checks that never started. In a TTY, the reporter shows a live header, a glyph and elapsed time per check, and a summary; `CI=1` or `--quiet` switches to plain lines with no ANSI. `quality-gate/run-gate.ts` orchestrates the step graph; `quality-gate/policy/` holds the pure plan/result/exit-code types; `quality-gate/adapters/` holds process capture, stream capture, presentation, and metric append. `VET_ACTIVE_STEP` is propagated to every step and a re-entry fails with exit 2.

1. `bun fmt --no-script --check` (non-mutating)
2. `bun audit`
3. `bun check` (`bun check -p tsconfig.check.json`, covering `src`, `quality-gate`, `git-hooks`, `mutation-testing`, `distribution`, `tests`, `test-support`, and `.cursor/hooks`)
4. `bun lint --type-aware`
5. `AGENT=1 bun test --coverage`
6. This repo's stepdown CLI in analyze (check) mode on `src`, `quality-gate`, `git-hooks`, `mutation-testing`, `distribution`, `tests`, and `test-support`
7. `@graffhyrum/rule-validator`
8. `@graffhyrum/crap4ts` (after `test`)
9. `@graffhyrum/deslop-please-ts`

`quality-gate/validate-staged.ts` refuses a commit when `git status --porcelain=v1` shows a staged path that also has unstaged edits. It then runs `@graffhyrum/file-selector --staged`. An empty selection exits 0. Otherwise it checks the selected paths with `bun fmt --no-script --check`, `oxlint --type-aware`, this repo's stepdown CLI in analyze mode, and `rule-validator`. `git-hooks/pre-commit.ts` is the thin adapter that calls the use case through its `Spawn` port and appends the metric. `.githooks/pre-commit` invokes `bun git-hooks/pre-commit.ts`. `git-hooks/setup.ts` sets `core.hooksPath` to `.githooks` when `.git` is present, and `prepare` runs it on `bun install`.

`.githooks/pre-push` and `.githooks/pre-merge-commit` invoke `bun git-hooks/pre-push.ts` with the hook name. That adapter runs `bun run vet` and appends the metric. Each hook writes a JSONL row to `.vet-metrics.jsonl`, which is gitignored.

## Releases

- Version bumps go through changesets (`.changeset/config.json`, `"access": "public"`). `bun run changeset` adds a changeset. `bun run version-packages` applies it.
- The package version in `package.json` is the version `npm publish` ships. This line is 1.0.0.
- Full-tree vet runs in the `pre-push` and `pre-merge-commit` hooks.
- `.github/workflows/publish.yml` runs on `v*` tags and `workflow_dispatch`. It checks out with `persist-credentials: false`, installs Bun canary and Node 26, runs `bun install --frozen-lockfile && bun run vet`, then `npm publish --provenance --access public` with npm Trusted Publishing (OIDC). On `v*` tags it creates a GitHub Release with `gh release create`. `prepublishOnly` builds `dist/` before the tarball is packed.

## Architecture

### Tooling layout

The repository has no `scripts/` directory. Tooling is grouped by responsibility, with dependencies pointing inward:

- `quality-gate/vet.ts` — composition root: step definitions, CLI parsing, preflight, signal handling. Only bin/tests import it.
- `quality-gate/run-gate.ts` — use case that orchestrates steps by their dependency graph. Imports `policy/` only.
- `quality-gate/validate-staged.ts` — use case for staged-file validation. Declares its own `Spawn` port and imports no adapters.
- `quality-gate/policy/` — pure plan, result, and exit-code types. No Bun, fs, or process imports.
- `quality-gate/adapters/` — process capture, stream capture, reporter, and metric append.
- `quality-gate/checks/` — standalone invocations of the external tools used by vet.
- `git-hooks/` — thin CLI adapters; they call use cases and append metrics.
- `mutation-testing/`, `distribution/`, `installers/` — ad-hoc mutation gate, release build/packaging, and installers.
- `test-support/` — shared test harness and verification helpers using the recommended `*.test-utils.ts` suffix, outside the `tests/` directory.

### Two-rule system

The analyzer has two violation rules registered via a plugin registry (`src/engine/registry.ts`):

- **stepdown** (`src/engine/rules/stepdown/rule.ts`): callers must appear before callees at module scope
- **nested** (`src/engine/rules/nested/rule.ts`): within a function body, logic comes before nested function declarations

Rules implement the `ViolationRule` interface from `src/engine/rules/shared/rule-context.ts`. Both rules delegate to functions in `src/engine/analyzer.ts`.

### Analysis to fix pipeline

1. `FileService` (`src/services/FileService.ts`) resolves globs, reads files, and parses with the TypeScript compiler API.
2. `buildRuleContext` (`src/engine/analyzer.ts`) builds call graphs and function metadata into a `RuleContext`.
3. Rules run against the `RuleContext` to produce `Violation[]`.
4. `analyzeParsedFile` assembles `AnalysisResult` (violations and circular dependencies).
5. The fixer (`src/engine/fixer/files.ts`, `src/engine/fixer/pipeline.ts`) uses topological sort via `src/engine/graph/algorithms.ts` to reorder functions.

### Shared AST infrastructure

`src/engine/graph/ast/` groups the AST helpers by responsibility:

- `call-graph.ts` — call graph construction, dependency extraction
- `categorize.ts` — node categorization (imports, exports, functions, other)
- `function-name.ts` — function-name extraction
- `traversal.ts` — node traversal and predicate search
- `utils.ts` — predicate helpers for AST nodes
- `src/engine/graph/algorithms.ts` — topological sort, cycle detection

### CLI

`src/cli.ts` is the package bin. CommanderJS registers `analyze` (default), `fix`, `doctor`, and `agents`.

**Commander.js help design idioms** (apply when modifying `src/cli.ts`):

- The idiomatic discoverability path is `stepdown-rule help <subcommand>` / `subcommand --help`. Do not duplicate subcommand option lists into the root help.
- `addHelpText("after", ...)` is for non-duplicating additions only: example invocations, doc links, env-var references.
- `showGlobalOptions: true` in `configureHelp` propagates shared parent options down into subcommand help.
- `configureHelp({ subcommandTerm: (cmd) => cmd.name() })` narrows the Commands table to name-only when usage strings are too wide.
- When writing a plan that changes help output, include a rendered mock of `--help` and explicitly note any content duplication.

## Test Fixtures

`fixtures/` contains purpose-built `.ts` files that exercise specific violation patterns (circular deps, factory methods, nested functions, DI containers, and others). Each fixture file has a header comment explaining the pattern it tests. The self-gate does not scan `fixtures/`; those files are the violation corpus.

## Documentation

- Post-mortems and retrospectives live in `docs/post-mortems/`. Name them `YYYY-MM-DD-slug.md`.
- Agent instructions live in this file. Do not add a `CLAUDE.md` copy.
- Other docs live in `docs/`.
- When docs overlap, keep one canonical file, update references, and prefer a regular file over a git symlink.
