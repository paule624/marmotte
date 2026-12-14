/** The commands that change something: sleep, wake, undo, clean, ai prune. Each says what it will do first. */
import { aiReport } from "../../src/core/ai";
import type { SleepRecord } from "../../src/core/sleep";
import { approved, type Ctx, Fail, json } from "./context";
import { bytes, table, tilde } from "./format";
import { roots } from "./show";

const where = (ctx: Ctx) => (ctx.flags.permanent ? "deleted for good" : "moved to the Trash");

/** Put projects to sleep: their regenerable folders go, Marmotte remembers how to bring them back. */
export async function sleep(ctx: Ctx, dirs: string[]): Promise<void> {
  if (!dirs.length) throw new Fail("which project? marmotte-cli sleep <folder>", 2);
  const { s } = ctx;
  const home = ctx.engine.sys.home;
  const plans = [];
  for (const root of roots(ctx, dirs)) plans.push(await ctx.engine.planSleep(root).catch((e) => { throw new Fail(`${tilde(root, home)}: ${e instanceof Error ? e.message : e}`); }));
  const total = plans.reduce((n, p) => n + p.totalBytes, 0);
  if (!ctx.flags.json) {
    for (const p of plans) {
      ctx.out(`${s.bold(p.name)} ${s.dim(tilde(p.root, home))}`);
      const rows = [
        ...p.folders.map((f) => [f.label, bytes(f.sizeBytes), f.ok ? s.dim(f.kind) : s.warn(`kept: ${f.reason}`)]),
        ...p.dockerImages.map((i) => [i.name, bytes(i.sizeBytes), s.dim("Docker image")]),
      ];
      table(rows, [1]).forEach((l) => ctx.out("  " + l));
      ctx.out(s.dim(`  wakes up with: ${p.wake.length ? p.wake.map((w) => w.run).join(", ") : "nothing to run"}`));
    }
    ctx.out();
  }
  if (!total) throw new Fail("nothing can go: every folder failed the safety check");
  if (!(await approved(ctx, `Put ${plans.length > 1 ? `these ${plans.length} projects` : plans[0].name} to sleep? ${bytes(total)} ${where(ctx)}.`))) return;
  const done: SleepRecord[] = [];
  for (const p of plans) {
    const rec = await ctx.engine.sleepProject(p.root, ctx.flags.permanent);
    done.push(rec);
    if (!ctx.flags.json) ctx.out(`${s.ok("✓")} ${rec.name} asleep, ${bytes(rec.freedBytes)} freed`);
  }
  if (ctx.flags.json) return json(ctx, done);
  if (!ctx.flags.permanent) ctx.out(s.dim("The space comes back when the Trash is emptied. Undo now: marmotte-cli undo <name>"));
}

/** The record of a project asleep, by name or by folder. */
async function record(ctx: Ctx, which: string | undefined): Promise<SleepRecord> {
  if (!which) throw new Fail("which project? give its name or its folder (marmotte-cli asleep lists them)", 2);
  const records = (await ctx.engine.burrow()).records;
  const [abs] = roots(ctx, [which]);
  const byPath = records.find((r) => r.project === abs);
  if (byPath) return byPath;
  const byName = records.filter((r) => r.name === which);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new Fail(`${byName.length} projects asleep are called ${which}: give the folder (${byName.map((r) => tilde(r.project, ctx.engine.sys.home)).join(", ")})`, 2);
  throw new Fail(`${which} is not asleep (marmotte-cli asleep lists the projects asleep)`, 2);
}

/** Run the commands that bring the folders back (pnpm install, uv sync…). */
export async function wake(ctx: Ctx, which: string | undefined): Promise<void> {
  const rec = await record(ctx, which);
  const say = (line: string) => (ctx.flags.json ? ctx.err(line + "\n") : ctx.out(ctx.s.dim(line)));
  try {
    await ctx.engine.wakeProject(rec.project, say);
  } catch (e) {
    throw new Fail(`${rec.name} did not wake up: ${e instanceof Error ? e.message : e}`);
  }
  if (ctx.flags.json) return json(ctx, { woken: rec.project });
  ctx.out(`${ctx.s.ok("✓")} ${rec.name} is awake`);
}

/** Put the folders back from the Trash: instant, nothing to reinstall. */
export async function undo(ctx: Ctx, which: string | undefined): Promise<void> {
  const rec = await record(ctx, which);
  try {
    await ctx.engine.undoSleep(rec.project);
  } catch (e) {
    throw new Fail(`${rec.name}: ${e instanceof Error ? e.message : e}`);
  }
  if (ctx.flags.json) return json(ctx, { restored: rec.project });
  ctx.out(`${ctx.s.ok("✓")} ${rec.name}: its folders are back from the Trash`);
}

/** Remove caches by path. The engine only accepts a path a recipe names (see core/clean.ts). */
export async function clean(ctx: Ctx, paths: string[]): Promise<void> {
  if (!paths.length) throw new Fail("which cache? marmotte-cli pantry and marmotte-cli ai list them", 2);
  const sys = ctx.engine.sys;
  const abs = roots(ctx, paths.map((p) => p.replace(/^~(?=\/|$)/, sys.home)));
  const sizes = await sys.dirSize(abs);
  const total = sizes.reduce((a, b) => a + b, 0);
  if (!(await approved(ctx, `Remove ${abs.length > 1 ? `${abs.length} caches` : tilde(abs[0], sys.home)}? ${bytes(total)} ${where(ctx)}.`))) return;
  const out = await ctx.engine.cleanCaches(abs, ctx.flags.permanent);
  if (ctx.flags.json) return json(ctx, out);
  for (const o of out) ctx.out(o.ok ? `${ctx.s.ok("✓")} ${tilde(o.path, sys.home)}` : `${ctx.s.warn("✗")} ${tilde(o.path, sys.home)}: ${o.error}`);
  if (out.some((o) => !o.ok)) throw new Fail("some caches were not removed");
}

/** Remove the old Claude Code versions the installer leaves; the one in use and the newest stay. */
export async function aiPrune(ctx: Ctx): Promise<void> {
  const versions = (await aiReport(ctx.engine.sys)).versions.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  if (!versions.length) {
    if (ctx.flags.json) return json(ctx, []);
    ctx.out("No old Claude Code version to remove.");
    return;
  }
  const total = versions.reduce((n, v) => n + v.sizeBytes, 0);
  if (!ctx.flags.json) {
    table(versions.map((v) => [`Claude Code ${v.label}`, bytes(v.sizeBytes)]), [1]).forEach((l) => ctx.out("  " + l));
    ctx.out();
  }
  if (!(await approved(ctx, `Remove ${versions.length} old Claude Code version${versions.length > 1 ? "s" : ""}? ${bytes(total)} ${where(ctx)}.`))) return;
  const removed: string[] = [];
  for (const v of versions) {
    await ctx.engine.removeAiVersion(v.id, ctx.flags.permanent);
    removed.push(v.label);
    if (!ctx.flags.json) ctx.out(`${ctx.s.ok("✓")} Claude Code ${v.label}`);
  }
  if (ctx.flags.json) json(ctx, { removed, freedBytes: total });
}
