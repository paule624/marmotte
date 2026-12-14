# Recipes

Each `.toml` file in this folder describes **Leftovers**: what dev tools leave on disk, that can be regenerated, and how Marmotte wakes them up. It's the easiest part to extend: a PR that adds a recipe doesn't touch the engine or the UI.

Recipes are bundled with the app at build time (`src/core/rules.ts`).

## Project Leftover (`[[project]]`)

A folder found **inside a project**, recognised by its name and by a marker file.

```toml
[[project]]
id = "node_modules"            # unique
name = "node_modules"          # shown in the app
ecosystem = "JavaScript"
dir = "node_modules"           # exact folder name, or "*suffix" ("*Previews.lrdata")
markers = ["package.json"]     # at least one of these files in the parent folder ("*.csproj" works)
inner_markers = []             # or: at least one of these files INSIDE the folder (e.g. pyvenv.cfg)
safety = "safe"                # safe = regenerable; caution = may hold something worth keeping
wake = [                       # how to wake it: the first step whose `if` file exists
  { if = "pnpm-lock.yaml", run = "pnpm install" },   # `if` is looked up to the project root;
  { run = "npm install" },                           # the command runs where it was found
]                              # wake = []: rebuilds itself on the next build
```

Commands run in a login shell on macOS and Linux, and in PowerShell on Windows. When a command only works in a Unix shell (`&&`, `.venv/bin/…`), give the PowerShell version too: `{ run = "…", windows = "…" }`.

## Shared cache (`[[cache]]`)

A folder at a known location, per OS. It goes to the Pantry.

```toml
[[cache]]
id = "xcode-derived-data"
name = "Xcode DerivedData"
ecosystem = "Apple"
paths = ["~/Library/Developer/Xcode/DerivedData"]
os = ["macos"]                 # macos, linux, android, windows; empty = everywhere
safety = "safe"
regenerate = "Rebuilt by Xcode"
section = "pantry"             # optional: "pantry" (default) or "ai" for the AI tab (rules/ai.toml)
```

## What makes a good recipe

- Only target what **regenerates** (builds, dependencies, caches). Never code or user data.
- When in doubt, `safety = "caution"`.
- Always a marker (`markers` or `inner_markers`) for generic names like `build` or `target`.
- Add a case in `tests/scan.test.ts` if the recipe has a trap.
