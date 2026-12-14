# Marmotte

[![CI](https://github.com/paule624/marmotte/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/paule624/marmotte/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/paule624/marmotte)](https://github.com/paule624/marmotte/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![macOS | Windows | Linux](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)

**Put the dev projects you're not working on to sleep. Wake them up when you need them.**

You have 40 projects in `~/dev` and you work on 4. The other 36 still hold their `node_modules`, `target`, `.venv`, `Pods` and `build` folders: tens of gigabytes. Marmotte finds them, checks when you last touched each one (last commit or checkout), and offers to **put them to sleep**: their regenerable folders go to the Trash, and Marmotte remembers the command that brings them back (`pnpm install`, `uv sync`, `pod install`…). The day you return to a project, **Wake up** runs those commands for you.

**And your AI tools?** The AI tab shows how much Claude Code, Claude Desktop, Cursor, Ollama and the others keep on your disk (22 GB on the author's Mac), and frees what comes back on its own: old Claude Code versions, caches. Your conversations are never touched.

Open source, macOS, Windows and Linux (Android experimental), extended through TOML recipes.

![Marmotte: find idle projects, put them to sleep, see what AI tools take, see what you freed](docs/demo.gif)

## Download

Get the latest version from [Releases](https://github.com/paule624/marmotte/releases/latest):

| System | File |
|---|---|
| macOS, Apple chip | `Marmotte_<version>_aarch64.dmg` |
| macOS, Intel | `Marmotte_<version>_x64.dmg` |
| Windows | `Marmotte_<version>_x64-setup.exe` (or the `.msi`) |
| Linux | `.AppImage`, `.deb` or `.rpm` |

The macOS app is not notarized yet: the first time, right-click it → **Open**. The Windows installer is not signed yet: if SmartScreen warns, click **More info** → **Run anyway**. From v0.2 on, Marmotte updates itself (Windows: from the `-setup.exe` install).

## What makes it different

Cleaners (`npkill`, `kondo`, DaisyDisk, CleanMyMac) answer "what takes up space?" and delete. Marmotte answers "what am I not working on?" and makes deletion **reversible in one click**:

- **The project, not the folder.** A pnpm monorepo is *one* project, woken up by *one* `pnpm install` at its root.
- **Inactivity, not size.** 1, 3 or 6 months without a commit.
- **Docker too**: the images a project's compose file built go to sleep with it, and `docker compose build` brings them back.
- **Game engines and mobile too**: Unity (`Library`, `Temp`), Unreal (`Intermediate`, `DerivedDataCache`), Godot, Xcode and SwiftPM builds, Carthage, Android NDK (`.cxx`), Visual Studio's `.vs`.
- **Not only code**: recipes for Final Cut Pro (render files, proxies), Premiere Pro (previews, media cache), Lightroom (previews) and DaVinci Resolve (render cache).
- **Duplicates**: files stored twice or more, identical byte for byte (size, then a BLAKE3 hash). The oldest copy is kept, the others can go to the Trash.
- **How much does Claude Code take on your disk?** The **AI** tab adds up what AI assistants, coding agents and local models keep: Claude Code, Claude Desktop, Cursor, Codex, Gemini CLI / Antigravity, Ollama, LM Studio, Hugging Face. It frees the old Claude Code versions its installer leaves behind (the one you run and the newest stay), Claude Desktop's caches, and, with a warning, its virtual machine and local models. Conversations are only shown: they are your history, and Claude Code keeps its memory next to them.
- **The Pantry** holds what belongs to no project: global caches, Docker build cache, Node, Python (pyenv, uv) and Rust (rustup) versions no project or virtualenv uses, iOS simulators whose runtime is gone, simulator runtimes older than the newest of their platform, Android emulator images no emulator uses.
- **Waking up**, which no other tool does: Marmotte picks the right command from the lockfiles (`pnpm-lock.yaml` → `pnpm install`, `uv.lock` → `uv sync`…) and runs it in your login shell, with your PATH.

## Screenshots

| | |
|---|---|
| ![Awake: the projects you can put to sleep, with what each one frees and the command that wakes it](docs/screenshots/awake.png) | ![Before a sleep: every folder that goes, and how it comes back](docs/screenshots/sleep-preview.png) |
| **Awake**: idle projects, what each frees, how it wakes up | **Before a sleep**: every folder that goes, and the wake-up command |
| ![Asleep: a project put to sleep, restorable from the Trash or woken up](docs/screenshots/asleep.png) | ![Pantry: global caches, Docker, simulators and unused tool versions](docs/screenshots/pantry.png) |
| **Asleep**: restore from the Trash in a second, or wake up | **Pantry**: caches, Docker, simulators, old Node and Python versions |
| ![AI: what Claude Code, Claude Desktop, Ollama and other AI tools take, and what can go](docs/screenshots/ai.png) | ![Report: space freed month by month, and a journal of every action](docs/screenshots/report.png) |
| **AI**: what AI tools take, old Claude Code versions, caches and models | **Report**: space freed month by month, and every action |

Demo data. Screens taken from `pnpm dev`, which runs the interface in a browser on made-up projects.

## Every day

- **Lives in the menu bar**: closing the window keeps Marmotte in the menu bar. It looks again every 6 hours and notifies you when projects can go to sleep. It can open at login, and it updates itself from GitHub releases.
- **Automatic sleep (opt-in)**: projects idle for 3, 6 or 12 months are announced by a notification, then put to sleep a day later if you didn't touch them or keep them awake. Always to the Trash.
- **Report**: how much Marmotte has freed since day one, month by month, with a journal of every sleep, wake-up and clean-up.
- **Several folders**: watch `~/dev`, `~/Documents` and an external drive together, and list folders Marmotte must never enter.

## Safety

- **Trash by default**, permanent deletion as an option.
- **Markers required**: a `target/` is only touched if a `Cargo.toml` or `pom.xml` sits next to it, a `.venv/` only if it holds a `pyvenv.cfg`.
- **A preview before every sleep**: the folders, Docker images and wake-up commands involved, with a warning above 5 GB.
- **Every removal is checked again**: before putting a project to sleep, the engine scans it again and checks every folder against the recipes.
- **Tool installs are never touched**: hidden folders in your home (`~/.nvm`, `~/.cargo`…) and global installs (`lib/node_modules`) are skipped by every scan and refused by every removal.
- **Several projects at once**: they go to sleep one after the other, in a queue you can cancel.
- **Nothing is written into your projects**: the list of sleeping projects lives in the app's data folder (`burrow.toml`).

## Platforms

| Platform | Status |
|---|---|
| macOS | ✅ v0.1. Grant "Full Disk Access" if you also want the caches in `~/Library` |
| Linux | ✅ v0.1, freedesktop Trash |
| Android | 🧪 experimental: shared storage only ("All files access" permission), no Trash. See [ADR 0001](docs/adr/0001-tauri-v2-with-a-separate-rust-core.md) |
| Windows | 🧪 new in v0.6: Recycle Bin, caches in `AppData`, wake commands run in PowerShell |

## Command line

The same engine runs in a terminal, with Node 20 or later, without installing the app:

```bash
npx marmotte-cli ai             # what Claude Code, Cursor, Ollama… take on disk
npx marmotte-cli ~/dev          # idle projects under ~/dev
npx marmotte-cli sleep ~/dev/old-app
npx marmotte-cli wake old-app   # pnpm install, uv sync… run for you
```

`marmotte-cli --help` lists every command. Nothing is removed without a preview and a question; `--yes` skips the question, `--json` gives output for scripts. The app and the command line share the same list of projects asleep.

**For coding agents** (Claude Code and others): no MCP server needed. An agent runs `marmotte-cli … --json` in its shell, or writes a short script against the library (`import { Engine, nodeSys } from "marmotte-cli"`), which keeps big results out of its context. [`cli/SKILL.md`](cli/SKILL.md) tells it how.

## Run it locally

You need [Rust](https://rustup.rs), Node 22+, pnpm, and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
pnpm install
pnpm tauri dev              # the app
pnpm dev                    # the UI alone, in a browser, with demo data
pnpm test                   # the engine's tests (Node, no Tauri needed)
pnpm build:cli              # the command line, in cli/dist
```

## Architecture

![Marmotte's architecture: the React UI drives a TypeScript engine, which matches folders against the TOML recipes and asks small Rust commands to list, size, trash and run](docs/architecture.svg)

The interface and every rule live in TypeScript; Rust only does what a web view can't (list and size folders, use the system Trash, run commands). Drawn with [Archify](https://github.com/tt-a1i/archify) from [`docs/architecture.archify.json`](docs/architecture.archify.json), where each block points to its source lines.

## Layout

```
rules/                  TOML recipes: what each tool leaves behind, and how to wake it
src/core/               The engine, in TypeScript: scan, projects, Docker, toolchains, sleep, wake
src-tauri/              The Tauri v2 shell: a few system calls (list, size, Trash, run), no logic
src/                    The React UI
tests/                  The engine's tests, run on Node with vitest
docs/adr/               Decisions
CONTEXT.md              The vocabulary (Leftover, Recipe, Marker, Burrow…)
```

## Contributing

PRs are welcome, especially **new recipes**: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
