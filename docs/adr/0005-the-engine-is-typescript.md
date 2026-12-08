# 0005: The engine is TypeScript, Rust only touches the system

**Status**: accepted, 2026-12-08. Supersedes the engine part of [0001](0001-tauri-v2-with-a-separate-rust-core.md).

## Context

The engine (scan, recipes, projects, Docker, sleep, wake) was a Rust crate. The maintainer writes TypeScript every day and Rust rarely, and the UI is already TypeScript. An engine in another language than its maintainer's slows every change down. We still want Tauri: a small app, and Android.

## Decision

- **The engine lives in `src/core`, in TypeScript**, with no Tauri import. It reaches the machine only through the `Sys` interface (`src/core/sys.ts`).
- **`src-tauri` implements `Sys` with a few generic Rust commands**: list folders, stat, read and write a text file, rename, size folders, move to the Trash or delete, run a command in a login shell. They hold no Marmotte rule.
- **Folder sizes stay in Rust.** Measuring a `node_modules` means stat-ing hundreds of thousands of files: in Rust with rayon it is one call; through IPC it would be one call per file.
- **The walk goes one level at a time**: `list` takes many folders at once, so a scan costs one round trip per depth level, not per folder.
- **Tests run on Node** (vitest) with a Node implementation of `Sys` (`tests/node-sys.ts`), no Tauri needed.
- The burrow file keeps its TOML format, so records written by the Rust version are read as they are.

## Consequences

- The safety checks (recheck before removal, markers, Trash by default) are in TypeScript now, next to the rest of the logic. `sys_remove` itself accepts any path: never call it outside `clean`, `sleep` and `removeToolchain`.
- The web view runs the engine, so a long scan keeps its JavaScript thread busy between round trips. The UI stays responsive because each round trip is awaited.
- A CLI (`npx marmotte`) is now a small step: `tests/node-sys.ts` is most of it.
