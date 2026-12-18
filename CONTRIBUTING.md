# Contributing

This repository publishes one standalone npm package, `@graffhyrum/stepdown-rule`. It is not a workspace package. Dependencies are semver ranges from the public npm registry, and there are no `workspace:*` specifiers.

User documentation lives in [README.md](README.md). Agent workflows live in [SKILL.md](SKILL.md).

## Set up

```sh
bun install --frozen-lockfile
bun run dev -- --help
bun run dev -- fixtures/clean.ts
bun run dev -- fixtures/stepdown-violation.ts
```

`bun run dev` runs `src/cli.ts`. `analyze` is the default command. `fixtures/clean.ts` prints a clean report and exits 0. `fixtures/stepdown-violation.ts` exits 1.

## Where the code lives

| Concern | Path |
| --- | --- |
| CLI entry | `src/cli.ts` |
| Rule registry | `src/engine/registry.ts` |
| Default rule registration | `src/engine/rules/shared/register-default-rules.ts` |
| `stepdown` rule | `src/engine/rules/stepdown/rule.ts` |
| `stepdown` detector | `src/engine/rules/stepdown/violation-detector.ts` |
| `nested` rule | `src/engine/rules/nested/rule.ts` |
| `nested` detector | `src/engine/rules/nested/violation-detector.ts` |
| Analysis and fix pipeline | `src/engine/pipeline.ts` |
| File discovery and parsing | `src/services/FileService.ts` |
| Library exports | `src/index.ts` |

Both rules implement the `ViolationRule` interface in `src/engine/rules/shared/rule-context.ts`. The analyzer builds a `RuleContext` with the call graph and function metadata. Rules read that context and return violations. The fixer uses a topological sort to reorder functions. The longer note is in [docs/rule-pipeline-architecture.md](docs/rule-pipeline-architecture.md).

## Adding a violation type

Each analysis needs a fix implementation. Add the type to `ACTIONABLE_VIOLATION_TYPES` in `src/engine/rules/shared/violation-coverage.ts`, add a fixture under `fixtures/`, and check that the fix reduces the violation count.

Fixture files carry a header comment that explains the pattern. The self gate skips `fixtures/`. That directory is the violation corpus.

## Design notes

1. Code should read like a narrative. Put the high-level function first and supporting detail below it.
2. Parse, don't guess. Detection runs on a TypeScript AST, so comments and strings do not become functions.
3. Fix only what is broken. `fix` rewrites only files with violations.
4. Preview before writing. `--dry-run` shows the rewrite.
5. Keep a machine-readable contract. `agents` returns a JSON envelope with `ok` and `exitCode`.

## Conventions

- Use Bun, not Node. Prefer `bun run` over `npm run` and `bunx` over `npx`.
- Do not add bash, sh, grep, xargs, or Python scripts.
- Do not add barrel files. Import from the source file, such as `./folder/foo`, not `./folder` or `./index`.
- Use Mermaid for diagrams.
- Delete unused functions and parameters. Do not rename them with an underscore.
- Keep one `GLOSSARY.md` and `docs/adr/` at the repo root. Do not add a `CLAUDE.md` copy.
- Keep one canonical file when docs overlap. Prefer a regular file over a git symlink.

## Checks

Run the full gate before you push.

```sh
bun test
bun run build
bun run typecheck
bun run fmt
bun lint --type-aware
bun run vet
```

`bun run vet` runs nine check-only steps. Formatting is a serial prepare step and the rest run concurrently. The checks are a format check, `bun audit`, `bun check`, type-aware lint, tests with coverage, this CLI in analyze mode, `rule-validator`, `crap4ts`, and `deslop-please-ts`. It never rewrites source. `bun run vet --help` lists the steps and `bun run vet --quiet` suppresses progress lines. Mutation testing runs ad hoc with `bun run mutate4ts`.

`bun run typecheck` runs `bun check -p tsconfig.check.json` over `src`, `quality-gate`, `git-hooks`, `mutation-testing`, `distribution`, `tests`, `test-support`, and `.cursor/hooks`.

## Hooks and commits

`quality-gate/validate-staged.ts` refuses a commit when a staged path also has unstaged edits. It then checks the staged files with a format check, type-aware lint, this CLI in analyze mode, and `rule-validator`. `.githooks/pre-commit` calls it. `bun install` runs `git-hooks/setup.ts`, which sets `core.hooksPath` to `.githooks`.

`.githooks/pre-push` and `.githooks/pre-merge-commit` call `bun git-hooks/pre-push.ts`, which runs `bun run vet`. Each hook appends a row to `.vet-metrics.jsonl`, which is gitignored.

The Cursor stop hook in `.cursor/hooks.json` runs `bun run vet --quiet`.

## Releases

Version bumps go through changesets in `.changeset/`. Run `bun run changeset` to add one and `bun run version-packages` to apply it. The version in `package.json` is what npm publishes.

`.github/workflows/publish.yml` runs on `v*` tags and manual dispatch. It installs Bun canary and Node 26, runs `bun install --frozen-lockfile && bun run vet`, then runs `npm publish --provenance --access public` with npm Trusted Publishing. On tags it creates a GitHub release with `gh release create`. `prepublishOnly` builds `dist/` before the tarball is packed.

## Checkout versus published package

`package.json` points `main` at `./dist/index.js`. `bun run build` writes that file. In this checkout, import from `src/index.ts` until you build `dist/`.

The library entry does not register rules. Call `registerDefaultRules()` from `src/engine/rules/shared/register-default-rules.ts` before you call `analyzeFiles`. The CLI imports that module and registers rules for you.

## Docs

Post-mortems live in `docs/post-mortems/` as `YYYY-MM-DD-slug.md`. Agent instructions live in [AGENTS.md](AGENTS.md). Issues and pull requests are welcome.
