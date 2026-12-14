# Changelog

All notable changes to Marmotte. Versions follow [semantic versioning](https://semver.org).

## Unreleased

### Added
- **Command line**: `npx marmotte-cli`, the same engine in a terminal (Node 20+). `ai` and `ai prune` for AI tools, `scan`, `pantry`, `asleep`, `sleep`, `wake`, `undo` and `clean`; a preview and a question before anything goes, `--yes` and `--json` for scripts and agents. It shares the app's list of projects asleep, and its Trash tickets, so either can undo the other's sleep. Coding agents use it without an MCP server: `--json` in their shell, or a script against the library; `cli/SKILL.md` tells them how.
- Publishing a release also publishes `marmotte-cli` to npm, from GitHub Actions and without a token (npm trusted publishing, with provenance).

## 0.7.0 · 2026-12-14

### Added
- **Put several projects to sleep at once**: tick their cards, then "Put the N chosen to sleep", idle or not. One preview lists them all.
- **AI tab**: how much Claude Code, Claude Desktop, Cursor, Codex, Gemini CLI / Antigravity, Ollama, LM Studio and Hugging Face take on disk, tool by tool. It removes the old Claude Code versions the installer leaves behind (the one in use and the newest stay, checked again before removal), and Claude Desktop's caches; its virtual machine, local models and Antigravity's browser recordings are offered with a warning. Conversations are shown, never removed. Recipes in `rules/ai.toml`, with a new `section = "ai"` field.

### Changed
- **Settings live in a window**, opened from the gear next to Rescan: deleting for good, emptying the Trash, putting projects to sleep on their own and opening at login. The footer keeps the scan count, and says so when deleting for good is on.

## 0.6.0 — 2026-12-09

### Added
- **Windows**: an installer in every release, with automatic updates. Folders go to the Recycle Bin and can be restored from Marmotte; caches are looked up in `AppData`; wake-up commands run in PowerShell.
- **More project types**: Unity (`Library`, `Temp`, `obj`), Unreal (`Intermediate`, `DerivedDataCache`), Godot (`.godot`), Xcode (`build`), Swift Package Manager (`.build`), Carthage, Android NDK (`.cxx`, `.externalNativeBuild`), Kotlin (`.kotlin`), Visual Studio (`.vs`) and Go (`vendor`, marked "caution": often committed).

## 0.5.0 — 2026-12-09

### Added
- **Marmotte empties its own Trash** after 30 days (7, 90 or never in the footer): the space really comes back, and nothing else in your Trash is touched. Until then, the Asleep tab shows how long a sleep can still be undone.

### Changed
- A new version is announced by a notification and at the top of the menu bar menu, where it installs in one click; Marmotte looks for one every 6 hours, not only at launch.

### Fixed
- "The signature verification failed" when installing an update: publishing a release no longer rebuilds its files, and Marmotte checks again right before installing.

## 0.4.0 — 2026-12-09

### Added
- A **preview before every wake-up**: the commands that will run and what they download again. Cancel if you clicked by mistake.
- **Put back to sleep** right after a wake-up, from the wake-up panel.
- **Restore from Trash**: undo a sleep in a second, folders come back from the Trash with nothing to reinstall (as long as the Trash isn't emptied).

### Changed
- On macOS, folders go to the Trash with the system API (no more request to control Finder), under a readable name: `my-app · apps › web › .next`.
- Faster CI and releases; Dependabot keeps dependencies fresh.

## 0.3.0 — 2026-12-09

### Added
- **Several folders** to watch (`~/dev`, `~/Documents`, an external drive), and folders to ignore entirely.
- **Automatic sleep** (opt-in): idle projects are announced by a notification, then put to sleep 24 hours later, always to the Trash.
- **Report** tab: what Marmotte has freed since day one, month by month, and a journal of every action.
- Pantry: unused **Python** (pyenv, uv) and **Rust** (rustup) versions. A Python a virtualenv runs on is never offered.
- Version files from asdf and mise (`.tool-versions`) are read too.
- A richer **menu bar** menu: the biggest projects ready to sleep, wake-ups, the queue, the Pantry, the Report, Rescan and settings, without opening the window.

### Fixed
- The page behind the sleep preview no longer scrolls with it.
- The Report now counts projects put to sleep before it existed.

## 0.2.0 — 2026-12-09

### Added
- A **preview before every sleep**: folders, Docker images and wake-up commands, with a warning above 5 GB.
- **Menu bar**: closing the window keeps Marmotte running; it rescans every 6 hours and notifies when projects can sleep.
- **Open at login** option.
- **Automatic updates** from GitHub releases (signed).
- Settings are remembered, the last folder is scanned again at launch.
- Search projects; **keep a project awake** so it is never offered for sleep.

## 0.1.0 — 2026-12-08

First release: find idle projects, put them to sleep (Trash by default), wake them up with the right command. Docker images per project, the Pantry (global caches, Docker, unused Node versions, simulators, Android images), duplicates, recipes for Final Cut Pro, Premiere Pro, Lightroom and DaVinci Resolve. macOS and Linux.
