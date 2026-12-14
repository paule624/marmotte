# Contributing to Marmotte

Thanks! Three ways to help, from easiest to most technical.

## 1. Add a recipe (5 minutes, no code)

Your favourite tool leaves gigabytes in your projects and Marmotte doesn't see them, or doesn't know how to wake them? Add an entry to [`rules/projects.toml`](rules/projects.toml) or [`rules/caches.toml`](rules/caches.toml). The format is described in [`rules/README.md`](rules/README.md).

Before opening the PR:

```bash
pnpm test
```

The `built-in rules parse` test checks that the TOML is valid and that ids are unique.

## 2. Report a false positive

Marmotte offered to put something to sleep that it shouldn't have, or a wake-up failed? That's the worst bug there is: open an issue with the path, what the parent folder contains, and the recipe involved.

## 3. Code

- The engine (`src/core`) is TypeScript and has no Tauri dependency: it talks to the machine through the small `Sys` interface (`src/core/sys.ts`). All the logic lives there; its tests run on Node (`tests/`, vitest).
- `src-tauri` only implements `Sys` in Rust: list and size folders, Trash, run a command. Add logic there only if TypeScript cannot do it fast enough.
- `pnpm dev` runs the UI in a browser with demo data (`src/mock.ts`).

Conventions: `pnpm build`, `pnpm test`, `cargo fmt` and `cargo clippy` must pass.

## 4. Branches and releases

- Work happens on `develop`: open your pull requests against it.
- `main` only holds released versions. For a release, move the "Unreleased" section of `CHANGELOG.md` under the new version and bump the version in `package.json`, `cli/package.json`, `src-tauri/tauri.conf.json` and the root `Cargo.toml` (through a pull request to `develop`), merge `develop` into `main`, then run the **Release** workflow on `main`. It builds the installers, signs the update files with the `TAURI_SIGNING_PRIVATE_KEY` secret (its public half is in `tauri.conf.json`), and drafts the GitHub release. Once you publish it, installed apps offer the update at their next launch. Publishing the release also publishes the command line to npm (`.github/workflows/publish-cli.yml`, no token: npm trusts that workflow), unless npm already has that version.
