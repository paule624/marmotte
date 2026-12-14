import type { Engine } from "../../src/core/engine";
import type { Style } from "./format";

/** What a command needs around the engine: output, questions, and the flags. */
export interface Ctx {
  engine: Engine;
  /** stdout: the result. */
  out(line?: string): void;
  /** stderr, written as is (no newline added): progress and messages, so `--json` output stays clean. */
  err(text: string): void;
  confirm(question: string): Promise<boolean>;
  /** A person is at the keyboard: progress can be drawn, questions can be asked. */
  tty: boolean;
  cwd: string;
  s: Style;
  flags: Flags;
}

export interface Flags {
  json: boolean;
  /** Do it without asking (for scripts and agents). */
  yes: boolean;
  /** Delete for good instead of moving to the Trash. */
  permanent: boolean;
  /** Projects with no commit for this many months count as idle. */
  months: number;
  /** List every project found, idle or not. */
  all: boolean;
}

/** A failure to report in one line, without a stack trace. */
export class Fail extends Error {
  constructor(message: string, readonly code = 1) {
    super(message);
  }
}

export function json(ctx: Ctx, value: unknown): void {
  ctx.out(JSON.stringify(value, null, 2));
}

/** Asks first, unless `--yes`. Without a terminal and without `--yes`, refuses. */
export async function approved(ctx: Ctx, question: string): Promise<boolean> {
  if (ctx.flags.yes) return true;
  if (!ctx.tty) throw new Fail("nothing done: add --yes to confirm without a terminal", 2);
  return ctx.confirm(question);
}

/** Draws "Scanning… 12,345 folders" on one line of stderr, only for a person. */
export function progress(ctx: Ctx, what: string): { tick(n: number): void; done(): void } {
  let last = 0;
  return {
    tick(n) {
      const t = Date.now();
      if (!ctx.tty || t - last < 100) return;
      last = t;
      ctx.err(`\r\x1b[2K${ctx.s.dim(`${what}… ${n.toLocaleString("en-US")} folders`)}`);
    },
    done() {
      if (ctx.tty) ctx.err("\r\x1b[2K");
    },
  };
}
