<div align="center">

```
███████╗████████╗███████╗██████╗  ██████╗ ██████╗ ███████╗███████╗████████╗
██╔════╝╚══██╔══╝██╔════╝██╔══██╗██╔═══██╗██╔══██╗██╔════╝██╔════╝╚══██╔══╝
███████╗   ██║   █████╗  ██████╔╝██║   ██║██████╔╝█████╗  █████╗     ██║
╚════██║   ██║   ██╔══╝  ██╔══██╗██║   ██║██╔══██╗██╔══╝  ██╔══╝     ██║
███████║   ██║   ███████╗██║  ██║╚██████╔╝██║  ██║███████╗███████╗   ██║
╚══════╝   ╚═╝   ╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═╝╚══════╝╚══════╝   ╚═╝    RULE
```

[![Bun 1.4.5](https://img.shields.io/badge/Bun-1.4.5-f9f1e1?logo=bun)](https://bun.sh)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Private](https://img.shields.io/badge/private-workspace-lightgrey)

**A TypeScript AST analyzer that checks — and can reorder — your code so callers sit above callees.**

[Quick example](#run-it-on-a-fixture) · [The two rules](#the-two-rules) · [Fix](#fix) · [Agents](#agents) · [Library entry](#library-entry) · [FAQ](#faq)

</div>

## TL;DR

**The problem.** The stepdown rule says a function should read top-down: high-level callers first, their helpers below. As a file grows, helpers drift above their callers and the file stops reading like a narrative. Manually keeping that order is tedious and easy to get wrong.

**The solution.** `@graffhyrum/stepdown-rule` parses TypeScript files, detects two classes of ordering violation, and can rewrite files so callers come first. It is published to npm and exposes both a CLI and a library entry.

**Why use stepdown-rule?**

| Feature | What you get |
| --- | --- |
| Two registered rules | `stepdown` for top-level call order, `nested` for nested-function placement |
| Check or fix | `analyze` reports violations; `fix` rewrites only files that have them |
| Safe preview | `--dry-run` shows the rewrite before writing |
| Multiple formats | Text by default, `--format json` (alias `--json`) for machines |
| Agent contract | `agents` prints a JSON envelope with `ok` and `exitCode`, documented in [SKILL.md](SKILL.md) |
| Library functions | `analyzeFiles` and `fixFiles` re-exported from `src/index.ts` |

## Quick example

You need [Bun](https://bun.sh) 1.4.5. From this directory, after `bun install` at the repository root:

```bash
bun run dev -- --help
bun run dev -- fixtures/clean.ts
bun run dev -- fixtures/stepdown-violation.ts
bun run dev -- analyze fixtures/clean.ts --format json
bun run dev -- agents analyze fixtures/clean.ts
bun run dev -- help fix
```

`bun run dev` is `bun run src/cli.ts`. `--help` exits 0 and lists `analyze`, `fix`, `doctor`, `agents`, and `help`. `analyze` is the default command.

`fixtures/clean.ts` already follows the rule: it prints `✓ 1 file analyzed, no violations` and exits 0. `fixtures/stepdown-violation.ts` has callers below callees and exits 1.

## Design philosophy

1. **Code should read like a narrative.** The high-level function comes first; supporting detail follows. That is the stepdown rule in one sentence.
2. **Parse, don't guess.** Detection runs on a TypeScript AST, so comments and strings do not masquerade as functions. See [the rule pipeline note](docs/rule-pipeline-architecture.md).
3. **Fix only what is broken.** `fix` rewrites only files with violations, so a clean file is never touched.
4. **Preview before writing.** `--dry-run` shows the rewrite; you decide when to apply it.
5. **Machine-readable contract.** The `agents` command returns a JSON envelope so an automated caller can branch on `ok` and `exitCode` — see [SKILL.md](SKILL.md).

## Comparison with alternatives

| Approach | What it does | Trade-off vs stepdown-rule |
| --- | --- | --- |
| ESLint custom rule | Can report ordering in source | Typically reports only; stepdown-rule also rewrites the file with `fix` |
| Manual code review | Catches ordering when a human notices | Not repeatable; the analyzer runs in a gate on every change |
| `dependency-cruiser` | Checks module-level dependency rules | Package-level, not function order within a file |
| `stepdown-rule` | AST-based detection plus reorder | Opinionated about one convention; it is not a formatter or a general linter |

## Installation

From the `ts-quality` repository root:

```bash
bun install
cd packages/stepdown-rule
```

The `bin` is `./src/cli.ts`. The package is published to npm as `@graffhyrum/stepdown-rule`; its license is MIT. Distribution is npm-only: no standalone platform binaries are compiled or shipped from this repo.

## Quick start

1. `bun run dev -- --help` to list the commands.
2. `bun run dev -- fixtures/clean.ts` to see a passing analyze run.
3. `bun run dev -- fixtures/stepdown-violation.ts` to see a failing one.
4. `bun run dev -- --rules stepdown` or `--rules nested` to narrow the rules (`stepdown`, `nested`, or both).
5. `bun run dev -- fix --dry-run <file>` to preview a rewrite, then drop `--dry-run` to apply it.
6. `bun run dev -- agents analyze fixtures/clean.ts` to get the JSON envelope for an automated caller.

## The two rules

Two rules are registered in [src/register-default-rules.ts](src/register-default-rules.ts):

| Rule | Fires when | Detector |
| --- | --- | --- |
| `stepdown` | A top-level caller whose callee is declared on an earlier line | [src/stepdown-violation-detector.ts](src/stepdown-violation-detector.ts) |
| `nested` | A nested function appears before other logic in a body | [src/nested-violation-detector.ts](src/nested-violation-detector.ts) |

`--rules` accepts `stepdown`, `nested`, or both. `-v` / `--verbose` includes circular-dependency warnings in the text report.

```text
source file ──► TypeScript AST ──► rule registry (stepdown | nested)
                                        │
                                        ├─► analyze ──► text | --format json
                                        └─► fix ──► --dry-run preview | rewrite file
```

## Command reference

| Command / flag | Effect |
| --- | --- |
| `analyze <patterns...>` | Default command; report violations |
| `fix <patterns...>` | Rewrite only files with violations |
| `fix --dry-run` | Preview the rewrite without writing |
| `--rules <list>` | `stepdown`, `nested`, or both |
| `--format json` / `--json` | JSON output |
| `-v, --verbose` | Include circular-dependency warnings in text reports |
| `doctor` | Environment diagnostics |
| `agents <args...>` | Print a JSON envelope on stdout |
| `help <command>` | Command help, e.g. `help fix` |
| `--help` | Show flags; exits 0 |

When you omit patterns, the argument text says discovery uses `src/**/*.ts`.

## Configuration

There is no separate config file; rules and format are flags. A scripted gate in `package.json`:

```json
{
  "stepdown": "stepdown-rule \"src/**/*.ts\" \"scripts/**/*.ts\" \"config.ts\"",
  "dev": "bun run src/cli.ts"
}
```

## Fix

`fix` rewrites only files that have violations. Do not point it at a fixture you need to keep. `--dry-run` previews the rewrite; the command help is `bun run dev -- help fix`.

## Agents

`agents` prints a JSON envelope on stdout. The workflows, exit codes, and decision tree are in [SKILL.md](SKILL.md).

```bash
bun run dev -- agents analyze fixtures/clean.ts
```

That command exits 0. The envelope has `"ok": true` and `"exitCode": 0`.

## Library entry

[src/index.ts](src/index.ts) re-exports `analyzeFiles` and `fixFiles`. `package.json` sets `main` to `./dist/index.js`, which `bun run build` writes. In this checkout, import the functions from `src/index.ts` until you have built `dist/`.

```ts
import { analyzeFiles, fixFiles } from "./src/index.ts";
```

## Exit codes

`analyze` exits 0 when no violations are found and 1 when they are. `--help` exits 0. The `agents` envelope carries its own `exitCode` field; the meanings are in [SKILL.md](SKILL.md).

## Develop

`bun run vet` runs the check-only 10-step gate: format, audit, typecheck, type-aware lint, coverage tests, this repo's stepdown CLI in analyze mode, rule-validator, crap4ts, deslop-please-ts, and mutate4ts. It does not rewrite source. `bun run dev` runs the CLI from source. How a file moves from parse to fix is in [the rule pipeline note](docs/rule-pipeline-architecture.md). Contributor notes are in [AGENTS.md](AGENTS.md).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `fixtures/stepdown-violation.ts` exits 1 | Expected — that fixture deliberately has callers below callees. Use `fixtures/clean.ts` for a passing example. |
| `fix` changed a file you wanted to keep | `fix` rewrites only files with violations; restore the file and use `--dry-run` first next time. |
| No files analyzed | When patterns are omitted, discovery uses `src/**/*.ts`; pass explicit patterns for other files. |
| Verbose text has circular-dependency warnings | `-v` / `--verbose` adds them intentionally; drop the flag for a quieter report. |
| Cannot import by package name | `main` points at `./dist/index.js`, which may not exist yet. Run `bun run build`, or import from `src/index.ts` in this checkout. |

## Limitations

- Published to the public npm registry as `@graffhyrum/stepdown-rule`.
- Checks one convention — function ordering — and is not a general linter or formatter.
- `fix` rewrites whole files; always preview with `--dry-run` first.
- Only two rules are registered by default.
- `dist/` must be built before importing by package name; import from `src/index.ts` in the checkout.

## FAQ

**What does `stepdown` check?** A top-level caller whose callee is declared on an earlier line.

**What does `nested` check?** A nested function that appears before other logic in a body.

**Does `analyze` modify files?** No. Use `fix` for rewrites, and `--dry-run` to preview them.

**Which rules run by default?** Both. Use `--rules` to select `stepdown`, `nested`, or both.

**What does the `agents` command return?** A JSON envelope on stdout with `"ok"` and `"exitCode"`. Workflows and the decision tree are in [SKILL.md](SKILL.md).

**Can I use it as a library?** Yes. `analyzeFiles` and `fixFiles` are exported from `src/index.ts`; after `bun run build`, import by package name.

## About Contributions

Issues and pull requests are welcome.
