---
name: marmotte-cli
description: Frees disk space on a developer's machine with the `marmotte-cli` command line. Use when the user asks why their disk is full, how much Claude Code or other AI tools take on disk, wants to clean old Claude Code versions, AI caches, node_modules/target/.venv of old projects, or to put idle projects to sleep and wake them up later.
---

# Marmotte from a coding agent

`marmotte-cli` (npm, Node 20+) finds the dev projects the user is not working on, puts them to
sleep (their regenerable folders go to the Trash, and Marmotte remembers the command that brings
them back), and shows what AI tools keep on disk. Run it with `npx marmotte-cli` if it is not
installed.

## Rules

- **Look first, remove second.** Every command that removes something shows a preview and asks.
  Show the user what will go and get their yes in the conversation before adding `--yes`.
- Use `--json` and filter the output (`jq`, or a short script) instead of reading it whole.
- Never remove AI conversations (`~/.claude/projects`): the CLI does not offer it, and Claude
  Code keeps its memory there. Items marked `"safety": "caution"` cannot all be downloaded again
  (local models, recordings): name the consequence before removing one.
- Everything goes to the Trash unless `--permanent`. Do not add `--permanent` on your own.

## Commands

| Command | What it does |
|---|---|
| `marmotte-cli ai --json` | AI tools by size, old Claude Code versions, AI caches, conversations |
| `marmotte-cli ai prune --yes` | removes the old Claude Code versions (the one in use and the newest stay) |
| `marmotte-cli [scan] <folder>… --json` | idle projects (no commit for 3 months; `--months 1`, `--all`) |
| `marmotte-cli pantry <folder>… --json` | shared caches, Docker, tool versions no project uses (slow: sizes every cache) |
| `marmotte-cli sleep <folder>… --yes` | puts projects to sleep |
| `marmotte-cli asleep --json` | the projects asleep |
| `marmotte-cli wake <name>` | runs `pnpm install`, `uv sync`… to bring a project back |
| `marmotte-cli undo <name>` | puts its folders back from the Trash instead (instant) |
| `marmotte-cli clean <path>… --yes` | removes caches listed by `ai` or `pantry`; any other path is refused |

Exit codes: 0 done, 1 failed, 2 wrong usage or not confirmed (no `--yes` without a terminal).

## Code instead of many calls

For anything beyond one command, write a short script against the library rather than chaining
calls: the result stays in the script, and only the answer comes back.

```js
// node --input-type=module -e "…"  (with marmotte-cli installed, or in a folder where it is)
import { Engine, nodeSys, idle } from "marmotte-cli";
const engine = new Engine(nodeSys());
const o = await engine.overview([process.env.HOME + "/dev"], [], () => {}, { pantry: false });
const old = idle(o.awake, 6).filter((p) => p.ecosystems.includes("JavaScript"));
console.log(old.map((p) => `${p.name}\t${p.totalBytes}`).join("\n"));
```

`engine.planSleep(root)` previews a sleep, `engine.sleepProject(root, false)` does it; both
check every folder again before anything goes.
