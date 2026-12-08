# 0003: Trash by default, and the core checks again before deleting

**Status**: accepted, 2026-12-08

## Context

A tool that deletes the wrong folder loses everyone's trust, forever.

## Decision

1. **Trash by default** (`trash` crate, macOS and freedesktop). Permanent deletion is an explicit checkbox. On Android, with no Trash, deletion is permanent.
2. **The UI sends a project root, never paths to delete**: the core scans that project again, then checks every folder (a real folder, not a symlink, recognised by a Recipe) right before removing it.
3. The scan never follows symlinks and never enters `.git` or `~/Library`.
