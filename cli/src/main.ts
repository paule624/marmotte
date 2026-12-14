/** `marmotte-cli`: parses the command line and runs one command. `run` is what the tests call. */
import { parseArgs } from "node:util";
import { Engine } from "../../src/core/engine";
import type { Sys } from "../../src/core/sys";
import { aiPrune, clean, sleep, undo, wake } from "./act";
import { type Ctx, Fail, type Flags } from "./context";
import { style } from "./format";
import { ai, asleep, pantry, scan } from "./show";

declare const __VERSION__: string;
export const VERSION = typeof __VERSION__ === "string" ? __VERSION__ : "dev";

export const HELP = `marmotte-cli: put the dev projects you are not working on to sleep, wake them up later.

Usage
  marmotte-cli [scan] [folder…]     idle projects under these folders (default: the current one)
  marmotte-cli ai                   what Claude Code, Cursor, Ollama and other AI tools take on disk
  marmotte-cli ai prune             remove the old Claude Code versions (the one in use and the newest stay)
  marmotte-cli pantry [folder…]     caches, Docker and tool versions that belong to no project
  marmotte-cli asleep               the projects asleep
  marmotte-cli sleep <folder>…      put projects to sleep: their regenerable folders go to the Trash
  marmotte-cli wake <name|folder>   run the commands that bring them back (pnpm install, uv sync…)
  marmotte-cli undo <name|folder>   put the folders back from the Trash instead
  marmotte-cli clean <path>…        remove caches listed by \`pantry\` or \`ai\`

Options
  --months <n>    idle after this many months without a commit (default 3)
  --all           list every project, idle or not
  --json          machine-readable output, for scripts and agents
  -y, --yes       do it without asking
  --permanent     delete for good instead of moving to the Trash
  -h, --help      this help
  -v, --version   the version

Nothing is removed without a preview and a question (or --yes). The app and the CLI share the
same list of projects asleep: https://github.com/paule624/marmotte`;

export interface Io {
  out(text: string): void;
  err(text: string): void;
  confirm(question: string): Promise<boolean>;
  tty: boolean;
  cwd: string;
}

/** Runs one command line; returns the exit code (0 done, 1 failed, 2 wrong usage or not confirmed). */
export async function run(argv: string[], sys: Sys, io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        months: { type: "string", default: "3" },
        all: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        yes: { type: "boolean", short: "y", default: false },
        permanent: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (e) {
    io.err(`marmotte-cli: ${e instanceof Error ? e.message : e}\nSee marmotte-cli --help\n`);
    return 2;
  }
  const { values: v, positionals } = parsed;
  if (v.help) return io.out(HELP + "\n"), 0;
  if (v.version) return io.out(VERSION + "\n"), 0;
  const months = Number(v.months);
  if (!Number.isFinite(months) || months < 0) {
    io.err("marmotte-cli: --months takes a number of months\n");
    return 2;
  }
  const flags: Flags = { json: !!v.json, yes: !!v.yes, permanent: !!v.permanent, months, all: !!v.all };
  const ctx: Ctx = {
    engine: new Engine(sys),
    out: (line = "") => io.out(line + "\n"),
    err: io.err,
    confirm: io.confirm,
    tty: io.tty,
    cwd: io.cwd,
    s: style(io.tty && !flags.json),
    flags,
  };

  const [cmd, ...rest] = positionals;
  try {
    switch (cmd) {
      case "ai":
        if (rest[0] === "prune") await aiPrune(ctx);
        else if (rest.length) throw new Fail(`unknown: ai ${rest.join(" ")} (try marmotte-cli ai prune)`, 2);
        else await ai(ctx);
        break;
      case "pantry": await pantry(ctx, rest); break;
      case "asleep": await asleep(ctx); break;
      case "sleep": await sleep(ctx, rest); break;
      case "wake": await wake(ctx, rest[0]); break;
      case "undo": await undo(ctx, rest[0]); break;
      case "clean": await clean(ctx, rest); break;
      case "scan": await scan(ctx, rest); break;
      // No command: scan the folders given, or the current one.
      default: await scan(ctx, positionals); break;
    }
    return 0;
  } catch (e) {
    const code = e instanceof Fail ? e.code : 1;
    io.err(`marmotte-cli: ${e instanceof Error ? e.message : e}\n`);
    return code;
  }
}
