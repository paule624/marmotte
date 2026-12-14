# marmotte-cli

**Put the dev projects you're not working on to sleep. Wake them up when you need them. And see what Claude Code and other AI tools take on your disk.**

The command line of [Marmotte](https://github.com/paule624/marmotte), the same engine as the app. Node 20 or later.

```bash
npx marmotte-cli ai             # what Claude Code, Claude Desktop, Cursor, Ollama… take on disk
npx marmotte-cli ai prune       # remove the old Claude Code versions the installer leaves behind
npx marmotte-cli ~/dev          # projects with no commit for 3 months, and what each one frees
npx marmotte-cli sleep ~/dev/old-app
npx marmotte-cli wake old-app   # runs pnpm install, uv sync… for you
```

```
$ npx marmotte-cli ai
21 GB taken by AI tools on this disk

  Claude Desktop             14 GB  ████████████████████████
  Claude Code                 5 GB  ████████
  Gemini CLI / Antigravity  1.5 GB  ███

Can be freed
  Claude Code: 6 old versions (2.1.332 to 2.1.337)  2.2 GB  marmotte-cli ai prune
  Claude Desktop cache                              826 MB  marmotte-cli clean "~/Library/Application Support/Claude/Cache"
```

## Commands

| | |
|---|---|
| `marmotte-cli [scan] [folder…]` | idle projects under these folders (default: the current one) |
| `marmotte-cli ai` | what AI tools take on disk |
| `marmotte-cli ai prune` | remove old Claude Code versions (the one in use and the newest stay) |
| `marmotte-cli pantry [folder…]` | caches, Docker and tool versions that belong to no project |
| `marmotte-cli asleep` | the projects asleep |
| `marmotte-cli sleep <folder>…` | put projects to sleep: their regenerable folders go to the Trash |
| `marmotte-cli wake <name\|folder>` | run the commands that bring them back |
| `marmotte-cli undo <name\|folder>` | put the folders back from the Trash instead |
| `marmotte-cli clean <path>…` | remove caches listed by `pantry` or `ai` |

Options: `--months <n>`, `--all`, `--json`, `-y/--yes`, `--permanent`.

## Safety

- Nothing is removed without a preview and a question. Without a terminal, `--yes` is required.
- Folders go to the Trash (`--permanent` to delete for good), and `undo` puts them back.
- Every folder is checked again right before it goes: only what a recipe names, never inside a protected folder.
- AI conversations are shown, never removed.

## For coding agents

No MCP server: an agent runs `marmotte-cli … --json` in its shell, or writes a short script against the library, so large results never fill its context:

```js
import { Engine, nodeSys, idle } from "marmotte-cli";
const engine = new Engine(nodeSys());
const o = await engine.overview(["/Users/me/dev"], [], () => {}, { pantry: false });
console.log(idle(o.awake, 6).map((p) => p.name));
```

[`SKILL.md`](SKILL.md) is a ready-made skill for Claude Code. MIT license.
