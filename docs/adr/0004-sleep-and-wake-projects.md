# 0004: Put projects to sleep and wake them up, rather than clean a disk

**Status**: accepted, 2026-12-08

## Context

The first draft, Exuvia, was a dark treemap of Leftovers, a selection, and a "Send to Trash" button. It looked too much like Purgatorius (the open-source Gmail cleaner that inspired it) and like existing disk cleaners.

## Decision

The unit is the **Project**, the criterion is **Inactivity**, and the action is **reversible**:

- **Sleep** moves the project's Leftovers to the Trash and writes its wake commands to the **Burrow** (`burrow.toml`, in the app's data folder, never inside the project so nothing lands in its git history).
- **Wake** runs those commands in a login shell (`$SHELL -lc`), so an app started from the Dock finds the same PATH as your terminal (nvm, Homebrew, pnpm). Output streams live. The project leaves the Burrow only if every command succeeds.
- A sleeping project that got its Leftovers back (woken by hand) leaves the Burrow on the next scan.
- Shared caches live in the **Pantry**: you empty them, you don't put them to sleep.
- Name: **Marmotte** (French for marmot), which hibernates.
- Look: the **meadow** (a grid of project cards, a marmot on each, drowsy when the project is ready for bed) above the **burrow** (sleeping projects curled up in their chambers).

## Consequences

- Marmotte runs commands: they only ever come from the embedded Recipes, never from the UI.
- Waking can fail (network, Node version): the project stays asleep and the error is shown.
