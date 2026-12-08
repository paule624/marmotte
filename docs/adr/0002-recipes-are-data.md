# 0002: Recipes are data, not code

**Status**: accepted, 2026-12-08

## Context

Marmotte is only as good as the list of Leftovers it recognises and knows how to bring back. That list has to grow with the community, without every contributor reading the engine.

## Decision

Each Recipe is a TOML entry in `rules/`, embedded in the binary at compile time (`include_str!`). A project Recipe:

- requires a **Marker** whenever its folder name is generic (`build`, `target`, `bin`, `vendor`);
- lists its **wake steps** (`wake`): the first step whose `if` file exists, looked up from the Leftover's folder up to the project root, wins, and its command runs where that file was found. A pnpm monorepo therefore gets a single `pnpm install`, at its root;
- `wake = []` means "rebuilds on the next build" (`.next`, `target`).

## Consequences

- Supporting a new tool is a PR of a few lines, checked by `pnpm test`.
- Recipes cannot be loaded from outside yet (`~/.config/marmotte`). To add when someone needs it.
