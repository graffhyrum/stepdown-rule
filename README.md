# stepdown-rule

`stepdown-rule` checks TypeScript files for the stepdown rule. If one function calls another, the caller must appear above the callee. Inside a function body, other statements must appear before a nested function declaration.

You run the command to list each violation. `stepdown-rule fix` reorders the functions. The package name is `@stepdown/analyzer`.

[![Test](https://github.com/graffhyrum/stepdown-rule/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/graffhyrum/stepdown-rule/actions/workflows/test.yml?query=branch%3Amain)

## Check a fixture from a checkout

You need [Bun](https://bun.sh). The [test workflow](.github/workflows/test.yml) installs Bun 1.4.3.

Clone the repository, install dependencies, and analyze a file that breaks the rule:

```shell
git clone https://github.com/graffhyrum/stepdown-rule.git
cd stepdown-rule
bun install
bun run dev -- fixtures/test-violations.ts
```

`bun run dev` runs `src/cli.ts`. The command prints one block per violation. The summary line is `Found 4 violations in 1 files`. The process exits with status 1. Bun then prints `error: script "dev" exited with code 1`.

Analyze a file that already follows the rule:

```shell
bun run dev -- fixtures/test-correct.ts
```

The summary line is `✓ 1 file analyzed, no violations`. The process exits with status 0.

## Install a release binary

A [GitHub Release](https://github.com/graffhyrum/stepdown-rule/releases) binary includes the Bun runtime. The release workflow publishes Linux x64, Linux arm64, macOS x64, macOS arm64, and Windows x64. Each binary has a line in `SHA256SUMS`.

Download the installer, read it, then run it.

### On macOS or Linux

```shell
curl -fsSL -o install.sh https://github.com/graffhyrum/stepdown-rule/releases/latest/download/install.sh
less install.sh   # review, then:
bash install.sh
```

The script verifies `SHA256SUMS` and copies the binary. It prints `Installed` and the destination path, then runs `stepdown-rule --version`. When `stepdown-rule` is missing from `PATH`, the script prints an `export PATH` line.

### On Windows

```powershell
Invoke-WebRequest -Uri https://github.com/graffhyrum/stepdown-rule/releases/latest/download/install.ps1 -OutFile install.ps1
# review install.ps1, then:
powershell -File .\install.ps1
```

`install.ps1` downloads `stepdown-rule-windows-x64.exe` and checks `SHA256SUMS`. The script stops when the processor architecture is ARM64.

### Pin a release

Set `VERSION` to a tag from the [releases page](https://github.com/graffhyrum/stepdown-rule/releases). Each of these commands installs the v0.4.5 assets:

```shell
VERSION=v0.4.5 bash install.sh
```

```powershell
$env:VERSION = 'v0.4.5'; powershell -File .\install.ps1
```

### Run the installer as it downloads

The commands above let you read the script before it runs. These commands run the script during the download:

```shell
curl -fsSL https://graffhyrum.github.io/stepdown-rule/install | bash
```

```powershell
irm https://graffhyrum.github.io/stepdown-rule/install.ps1 | iex
```

GitHub Pages serves the [Unix installer](https://graffhyrum.github.io/stepdown-rule/install) and the [Windows installer](https://graffhyrum.github.io/stepdown-rule/install.ps1). [Install channels](docs/install-channels.md) describes the two publish paths.

## Common commands

These commands match `src/cli.ts` in this repository. A release binary matches the tag you installed.

Quote every glob. The shell expands an unquoted `*`.

A command with no pattern analyzes `src/**/*.ts`. The command expands a directory argument to `**/*.ts` under that directory. `fix` writes a file when that file has a violation and the fix reports a change. `--dry-run` prints a diff and leaves the file unchanged.

```shell
stepdown-rule
stepdown-rule analyze "src/**/*.ts"
stepdown-rule analyze src
stepdown-rule fix "src/**/*.ts"
stepdown-rule fix fixtures/test-violations.ts --dry-run
stepdown-rule analyze --json
stepdown-rule analyze --verbose
stepdown-rule analyze --rules stepdown,nested
stepdown-rule analyze --ignore "**/*.test.ts"
```

`stepdown-rule help analyze`, `stepdown-rule help fix`, and `stepdown-rule help agents` print the flags for those commands.

In this repository, `stepdown-rule doctor` prints findings about the checkout. Before `bun run build`, it reports that `dist/cli.js` is missing. `stepdown-rule doctor --health` prints `healthy`.

## Order callers above callees

`main` calls `formatUser` and `loadUser`, so `main` appears first:

```typescript
function main(): string {
	return formatUser(loadUser());
}

function formatUser(name: string): string {
	return name.trim();
}

function loadUser(): string {
	return "ada";
}
```

The command reports no violations for this file and exits with status 0.

## What the command reports

The command runs two rules when you omit `--rules`:

- The `stepdown` rule requires the caller to appear before the callee at module scope.
- The `nested` rule requires a nested function declaration to appear after the other statements in that function body.

`stepdown-rule fix` reorders functions in a file that has a violation. The summary counts circular dependencies. `fixtures/test-circular.ts` exits with status 0. The summary line is `Found 1 circular dependency in 1 files`.

`--verbose` prints the names in the cycle. `--json` includes `circularDependencies` on each file.

[Rule pipeline architecture](docs/rule-pipeline-architecture.md) describes the parse, analyze, and fix steps.

## Configuration

Add `.stepdownrc.json` in the directory where you run the command. The file's `ignore` field is an array of glob strings. The resolver always skips `**/node_modules/**`, `**/dist/**`, `**/coverage/**`, and `**/*.d.ts`.

```json
{
	"$schema": "./stepdown-schema.json",
	"ignore": ["**/*.test.ts", "**/*.spec.ts"]
}
```

The schema file in this repository is `stepdown-schema.json`. Pass `--config` with a path to load a different file. When you pass `--ignore`, that list replaces `ignore` from the file. A file that sets `ignore` to a string exits with status 4.

## Commands for agents

`stepdown-rule agents analyze` and `stepdown-rule agents fix` each print one JavaScript Object Notation (JSON) object on stdout. [SKILL.md](SKILL.md) lists the fields, the exit codes, and the other agent commands.

```shell
stepdown-rule agents analyze "src/**/*.ts"
stepdown-rule agents fix "src/**/*.ts" --dry-run
stepdown-rule agents schema rules
```

`stepdown-rule agents schema rules` prints each rule id and its description.

## Development

From a checkout, with Bun on `PATH`:

```shell
bun install
bun test
bun run typecheck
bun run lint
bun run vet
```

`bun test` runs the tests. The test workflow runs that command. `bun run typecheck` runs `bun check -p tsconfig.check.json`. `bun run lint` runs `oxlint` and `oxfmt --check`.

`bun run vet` runs `build`, then `typecheck`, then `fix`, then `custom-hooks`, then `test:coverage`. The `fix` script writes linter and formatter changes.

`bun link` in this repository adds the `stepdown-rule` command on `PATH`. That command runs `src/cli.ts`. On Linux, `bun run build` writes `dist/index.js`, `dist/cli.js`, and the host binary `dist/stepdown-rule`. On Windows the host binary name ends in `.exe`.

`bun run compile:release` writes the five release binaries and `SHA256SUMS` under `dist/release/`.

[AGENTS.md](AGENTS.md) records the contributor conventions. Report defects in [GitHub issues](https://github.com/graffhyrum/stepdown-rule/issues).

## License

The license is [MIT](LICENSE).
