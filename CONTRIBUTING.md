# Contributing to Marmotte

Thanks! Three ways to help, from easiest to most technical.

## 1. Add a recipe (5 minutes, no Rust)

Your favourite tool leaves gigabytes in your projects and Marmotte doesn't see them, or doesn't know how to wake them? Add an entry to [`rules/projects.toml`](rules/projects.toml) or [`rules/caches.toml`](rules/caches.toml). The format is described in [`rules/README.md`](rules/README.md).

Before opening the PR:

```bash
cargo test -p marmotte-core
```

The `builtin_rules_parse` test checks that the TOML is valid and that ids are unique.

## 2. Report a false positive

Marmotte offered to put something to sleep that it shouldn't have, or a wake-up failed? That's the worst bug there is: open an issue with the path, what the parent folder contains, and the recipe involved.

## 3. Code

- The engine (`crates/marmotte-core`) has no Tauri dependency. All the logic lives there, with its tests.
- `src-tauri` only relays.
- `pnpm dev` runs the UI in a browser with demo data (`src/mock.ts`).

Conventions: `cargo fmt`, `cargo clippy`, and `pnpm build` must pass.
