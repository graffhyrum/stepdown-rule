# Vendored frontend provenance and sync

The 5 parser files under `src/` (`typescript.blood`, `lexer.blood`, `expr.blood`, `stmt.blood`,
`diagnostic.blood`) are vendored from `anomalyco/psychoscript` (MIT), pinned to commit
`430022e57b26604c9ea329e3c05abd0f8b3e83ba` (`2026-12-23T01:45:12Z`), path `blood/psychoscript/src/`.
`src/shims.blood` and `src/stepdown_analyze.blood` are ours.

## Local patches to the vendored frontend

1. `src/typescript.blood` `ts_strip_params`: constructor parameter-property modifiers
   (`public`/`private`/`protected`/`readonly`/`override`) are erased with `ts_erase` instead of
   rejected, preserving line breaks and UTF-16 column offsets. Required for 177/177 self-gate
   parse coverage.
2. Parser-only subset: `vm/value.blood` dependencies (`big_from_str`, `big_to_str`,
   `val_f64_to_str`) are supplied by `src/shims.blood`, which implements BigInt validation and
   radix conversion locally.

## Verify drift

```sh
bun blood-port/sync-upstream.mjs
```

The script fetches the pinned upstream commit into a temp directory, copies the 5 files to
`blood-port/src/`, and prints the unified diff of our local patches against upstream. It never
overwrites `src/` automatically. To upgrade, change `PIN` in the script and re-apply the patches
listed above, then rerun all `parity*.mjs` harnesses and `bun run vet`.
