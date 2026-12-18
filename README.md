<div align="center">

<img src="https://raw.githubusercontent.com/graffhyrum/stepdown-rule/main/docs/assets/banner.svg" alt="stepdown-rule" width="480" height="96">

[![npm version](https://img.shields.io/npm/v/@graffhyrum/stepdown-rule)](https://www.npmjs.com/package/@graffhyrum/stepdown-rule)
[![Bun 1.4.5](https://img.shields.io/badge/Bun-1.4.5-f9f1e1?logo=bun)](https://bun.sh)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)

**A TypeScript AST analyzer that checks, and can reorder, your code so callers sit above callees.**

[Install](#install) · [Quick start](#quick-start) · [The two rules](#the-two-rules) · [Fix](#fix) · [Configuration](#configuration) · [CLI reference](#cli-reference) · [Agents](#agents) · [Library](#library) · [FAQ](#faq)

</div>

## What it does

The stepdown rule asks a function to read top down. Put the high-level caller first and its helpers below it. As a file grows, helpers drift above their callers and the file stops reading in that order.

`stepdown-rule` reads TypeScript files with the compiler API. It reports two kinds of ordering drift and can rewrite a file so callers come first. It ships as one npm package with a CLI and a library entry.

| Feature | What you get |
| --- | --- |
| Two rules | `stepdown` for top-level call order and `nested` for nested-function placement |
| Check or fix | `analyze` reports violations and `fix` rewrites only files that have them |
| Safe preview | `fix --dry-run` shows the rewrite before any file changes |
| Machine output | `--format json` for tools, or `agents` for a JSON envelope |
| Library entry | `analyzeFiles` and `fixFiles` are exported from the package root |

## Install

You need Bun 1.4.5 or later. The published CLI uses a Bun shebang.

```sh
bun add -d @graffhyrum/stepdown-rule
```

Run it through `bunx` or from a package script.

```json
{
	"scripts": {
		"stepdown": "stepdown-rule 'src/**/*.ts' 'tests/**/*.ts'"
	}
}
```

Quote glob patterns. If you leave them unquoted, your shell expands them before the CLI sees them.

Distribution is npm only. There are no standalone platform binaries.

## Quick start

1. Check your source files with `bunx stepdown-rule 'src/**/*.ts'`.
2. Read the report. The command exits 0 when it finds no violations and 1 when it does.
3. Preview a rewrite with `bunx stepdown-rule fix 'src/**/*.ts' --dry-run`.
4. Apply the rewrite with `bunx stepdown-rule fix 'src/**/*.ts'`.
5. Limit the run with `--rules stepdown` or `--rules nested`.

If you omit patterns, the CLI scans `src/**/*.ts`.

## The two rules

| Rule | Fires when |
| --- | --- |
| `stepdown` | A top-level caller, including module-level code, sits below the function it calls |
| `nested` | A nested function sits above other logic in the same body |

Both rules run by default. Pass `--rules stepdown` or `--rules nested` to run one. Use `-v` or `--verbose` to add circular-dependency warnings to the text report.

## Compared with other checks

| Approach | What it does | Difference |
| --- | --- | --- |
| ESLint custom rule | Reports ordering in source | `stepdown-rule` also rewrites the file with `fix` |
| Manual code review | Catches ordering when a reviewer notices it | The analyzer runs as a gate on every change |
| `dependency-cruiser` | Checks module-level dependency rules | This tool checks function order inside one file |
| A formatter | Rewrites layout | This tool checks one convention and is not a formatter |

## Fix

`fix` rewrites only files with violations. A clean file is never touched.

Always preview first.

```sh
bunx stepdown-rule fix 'src/**/*.ts' --dry-run
```

Drop `--dry-run` to write the reordered files.

## Configuration

There is no config file by default. The CLI looks for `.stepdownrc.json` in the current directory and reads `ignore` patterns from it.

```json
{
	"ignore": ["dist/**", "**/*.test.ts"]
}
```

CLI flags override file values. A missing config file is not an error. Print the config schema with `stepdown-rule agents schema config`, or read [stepdown-schema.json](stepdown-schema.json).

## CLI reference

`analyze` is the default command, so `stepdown-rule 'src/**/*.ts'` and `stepdown-rule analyze 'src/**/*.ts'` do the same thing.

| Command | Effect |
| --- | --- |
| `analyze <patterns...>` | Report violations. Exits 1 when it finds any. |
| `fix <patterns...>` | Rewrite files that have violations. |
| `doctor` | Diagnose and, with `--fix`, repair an installation. |
| `agents <command>` | Run an agent-oriented command with a JSON envelope on stdout. |
| `help <command>` | Show help for one command. |
| `--help` | Show help and exit 0. |
| `--version` | Print the installed version. |

| Flag | Effect |
| --- | --- |
| `--ignore <patterns...>` | Exclude matching files. |
| `--config <file>` | Read config from a specific path. Default is `.stepdownrc.json`. |
| `--rules <ids>` | Run a comma-separated subset of `stepdown` and `nested`. |
| `--format <format>` | Choose `human`, `json`, or `agents`. Human is the default. |
| `--json` | Alias for `--format json`. |
| `-v, --verbose` | Add circular-dependency warnings to human output. `analyze` only. |
| `--dry-run` | Preview a fix without writing files. `fix` only. |

Scoped file flags such as `--files`, `--files-from`, and `--baseline` appear in `stepdown-rule help analyze` and `stepdown-rule help fix`.

## Agents

`agents` writes one JSON object to stdout. Diagnostics go to stderr. Use it when a script or an AI agent needs to branch on the result.

```sh
bunx stepdown-rule agents analyze 'src/**/*.ts'
bunx stepdown-rule agents fix 'src/**/*.ts' --dry-run
```

The envelope includes `ok`, `exitCode`, `summary`, `results`, and `errors`. The commands, exit codes, and decision tree are in [SKILL.md](SKILL.md).

## Library

The package root exports `analyzeFiles` and `fixFiles`. Register the default rules before you call them. The CLI registers rules for you, but a library caller must do it explicitly.

```ts
import { analyzeFiles, fixFiles } from "@graffhyrum/stepdown-rule";
import { registerDefaultRules } from "@graffhyrum/stepdown-rule/src/engine/rules/shared/register-default-rules.ts";

registerDefaultRules();

const [analysis] = await analyzeFiles(["src/**/*.ts"], { ignore: [] });
console.log(analysis.violations);

const fixes = await fixFiles({
	patterns: ["src/**/*.ts"],
	config: { ignore: [] },
	dryRun: true,
});
```

The `src` directory ships in the package, so the registration import resolves after install. `analyzeFiles` takes patterns, a config, and optional file service, resolved file list, and registry. `fixFiles` takes an object with `patterns`, `config`, and optional `dryRun`, `fileService`, `registry`, and `resolvedFiles`.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | Violations from `analyze`, or fix errors |
| 2 | Usage error |
| 3 | No files matched |
| 4 | Invalid config |
| 5 | Internal error |

The `agents` envelope repeats the code in its `exitCode` field.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| No files were analyzed | Quote the glob and check that it matches your files. Exit code 3 means no files matched. |
| `fix` changed a file you wanted to keep | Restore the file and preview with `--dry-run` before you apply a fix. |
| Config errors on startup | Check the JSON in `.stepdownrc.json`. Exit code 4 means the config is invalid. |
| Text output shows circular dependencies | That comes from `-v` or `--verbose`. Drop the flag for a quieter report. |
| The library reports no violations | Call `registerDefaultRules()` before `analyzeFiles`. |

## Releasing to npm

Version bumps use changesets. Publishing uses a GitHub Actions workflow. You cut the version locally and push a `v*` tag. The workflow builds, tests, and publishes the package, so `npm publish` never runs from your machine.

### Cut a version

Run these steps from the repository root on `main`.

1. Add a changeset with `bun run changeset`. Choose `patch`, `minor`, or `major` to match the change. The command writes a Markdown file in `.changeset/`.
2. Apply the changesets with `bun run version-packages`. The command bumps the version in `package.json`, updates `CHANGELOG.md`, and deletes the changeset files it consumed.
3. Run `bun run vet`. Fix every failure before you continue.
4. Commit the version changes and push them to `main`. The pre-push hook runs `bun run vet` again.

### Publish

1. Tag the commit with a version that matches `package.json`, for example `git tag -a v1.2.0 -m "v1.2.0"`.
2. Push the tag with `git push origin v1.2.0`.

The `v*` tag starts [`.github/workflows/publish.yml`](.github/workflows/publish.yml). The workflow runs `bun install --frozen-lockfile` and `bun run vet`, then publishes with `npm publish --provenance --access public`. The `prepublishOnly` script builds `dist/` during the publish. A tagged run also creates a GitHub Release with generated notes.

### Verify the release

Check the workflow run in the Actions tab, the version on the [npm package page](https://www.npmjs.com/package/@graffhyrum/stepdown-rule), and the GitHub Release. A pushed tag is not a release until the workflow finishes.

Run the Publish to npm workflow from the Actions tab with `workflow_dispatch` to publish a build without creating a GitHub Release.

## FAQ

**What does `stepdown` check?** A top-level caller, including module-level code, whose callee is declared on an earlier line.

**What does `nested` check?** A nested function that appears before other logic in a body.

**Does `analyze` modify files?** No. Use `fix` to rewrite files and `--dry-run` to preview the rewrite.

**Which rules run by default?** Both. Use `--rules` to select one.

**Can I use it as a library?** Yes. See [Library](#library). Register the default rules before you call `analyzeFiles` or `fixFiles`.

**Where do I find contributor docs?** See [CONTRIBUTING.md](CONTRIBUTING.md).
