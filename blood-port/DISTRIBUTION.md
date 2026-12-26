# Native CLI distribution

All consuming repos invoke `stepdown-rule` as a CLI (`analyze`, `fix`); none import the published
library exports. A native distribution therefore only needs to replace the `bin` entrypoint, not
the `main`/`types` library surface.

## Build and install

```sh
bun blood-port/install-native.mjs --target /path/to/bin/stepdown-rule
```

`install-native.mjs` runs `blood check` and `blood build` from `blood-port/`, then writes a POSIX
launcher that execs the built `blood-port/ps` binary. It is fail-closed: if the toolchain or build
fails, installation aborts rather than writing a broken launcher.

## Platform requirements

Blood 0.0.22 compiles native binaries through Clang 16+ and LLVM. Supported targets are Linux
x86-64-v3, Linux arm64, and macOS 15+ arm64. A published npm package would need either prebuilt
binaries per platform in optionalDependencies or a postinstall build with the Blood toolchain
installed; the launcher assumes the binary is present and does not fall back to TypeScript.

## Rollout

To switch a consumer, point `bin.stepdown-rule` at `blood-port/bin/stepdown-rule` in a package
release. Keep `src/cli.ts` and `dist/` intact during rollout so `main`/`types` consumers and
`distribution/pack-smoke.ts` continue to work. `blood-port/bin-parity.mjs` checks launcher
parity against the existing bin across analyze, fix, report, doctor, help, version, and error cases.

`package.json` is deliberately untouched on this experimental branch; no changeset or release
version bump is implied.
