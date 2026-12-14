/** The commands that only look: scan, ai, pantry, asleep. */
import { aiReport } from "../../src/core/ai";
import type { Overview, ProjectView } from "../../src/core/engine";
import { builtinRules } from "../../src/core/rules";
import { scanCaches } from "../../src/core/scan";
import { resolve } from "node:path";
import { toPosix } from "../../src/core/sys";
import { type Ctx, json, progress } from "./context";
import { ago, bytes, table, tilde } from "./format";

const DAY = 86_400;

export function roots(ctx: Ctx, dirs: string[]): string[] {
  return (dirs.length ? dirs : [ctx.cwd]).map((d) => toPosix(resolve(ctx.cwd, d)));
}

async function overview(ctx: Ctx, dirs: string[], pantry: boolean): Promise<Overview> {
  const p = progress(ctx, pantry ? "Scanning (sizing the Pantry can take a minute)" : "Scanning");
  try {
    return await ctx.engine.overview(roots(ctx, dirs), [], p.tick, { pantry });
  } finally {
    p.done();
  }
}

export function idle(projects: ProjectView[], months: number, now = Date.now() / 1000): ProjectView[] {
  return projects
    .filter((p) => p.totalBytes > 0 && p.lastActivity != null && (now - p.lastActivity) / DAY >= months * 30)
    .sort((a, b) => b.totalBytes - a.totalBytes);
}

const quote = (p: string) => (/^[\w./~-]+$/.test(p) ? p : `"${p}"`);

/** Idle projects under the folders given (the current one by default). */
export async function scan(ctx: Ctx, dirs: string[]): Promise<void> {
  const o = await overview(ctx, dirs, false);
  const list = ctx.flags.all ? [...o.awake].sort((a, b) => b.totalBytes - a.totalBytes) : idle(o.awake, ctx.flags.months);
  const total = list.reduce((s, p) => s + p.totalBytes, 0);
  if (ctx.flags.json) return json(ctx, { roots: o.roots, months: ctx.flags.all ? null : ctx.flags.months, totalBytes: total, projects: list, asleep: o.sleeping });

  const { s } = ctx;
  const home = ctx.engine.sys.home;
  const where = o.roots.map((r) => tilde(r, home)).join(", ");
  if (!list.length) {
    const m = ctx.flags.months;
    ctx.out(ctx.flags.all ? `No project found in ${where}.` : `No project idle for ${m} month${m === 1 ? "" : "s"} in ${where}. ${s.dim(m > 1 ? "Try --months 1 or --all." : "Try --all.")}`);
    return;
  }
  const since = ctx.flags.all ? "" : ` with no commit for ${ctx.flags.months} month${ctx.flags.months === 1 ? "" : "s"}`;
  ctx.out(`${s.bold(bytes(total))} in ${list.length} project${list.length > 1 ? "s" : ""}${since} ${s.dim(`(${where})`)}`);
  ctx.out();
  const rows = list.map((p) => [s.bold(p.name), bytes(p.totalBytes), s.dim(ago(p.lastActivity)), p.wake.length ? p.wake.map((w) => w.run).filter((r, i, a) => a.indexOf(r) === i).join(", ") : s.dim("nothing to run")]);
  table(rows, [1]).forEach((l) => ctx.out("  " + l));
  ctx.out();
  ctx.out(s.dim(`Put one to sleep: marmotte-cli sleep ${quote(tilde(list[0].root, home))}`));
  if (o.sleeping.length) ctx.out(s.dim(`${o.sleeping.length} asleep already: marmotte-cli asleep`));
}

/** What AI assistants, coding agents and local models keep on disk. */
export async function ai(ctx: Ctx): Promise<void> {
  const sys = ctx.engine.sys;
  // Only the AI recipes: sizing the whole Pantry (pnpm store, npm cache…) can take a minute.
  const rules = builtinRules();
  const [report, caches] = await Promise.all([aiReport(sys), scanCaches(sys, { ...rules, caches: rules.caches.filter((c) => c.section === "ai") })]);
  const aiCaches = caches.findings.filter((f) => f.section === "ai").sort((a, b) => (a.safety === b.safety ? b.sizeBytes - a.sizeBytes : a.safety === "safe" ? -1 : 1));
  if (ctx.flags.json) return json(ctx, { ...report, caches: aiCaches });

  const { s } = ctx;
  const home = sys.home;
  if (!report.tools.length) {
    ctx.out("No AI tool takes much room on this disk.");
    return;
  }
  ctx.out(`${s.bold(bytes(report.totalBytes))} taken by AI tools on this disk`);
  ctx.out();
  const max = report.tools[0].sizeBytes;
  const bar = (n: number) => "█".repeat(Math.max(1, Math.round((n / max) * 24)));
  table(report.tools.map((t) => [t.name, bytes(t.sizeBytes), s.dim(bar(t.sizeBytes))]), [1]).forEach((l) => ctx.out("  " + l));

  const versions = report.versions.reduce((n, v) => n + v.sizeBytes, 0);
  const rows: string[][] = [];
  if (report.versions.length) {
    const labels = report.versions.map((v) => v.label).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    rows.push([`Claude Code: ${labels.length} old version${labels.length > 1 ? "s" : ""} ${s.dim(labels.length > 1 ? `(${labels[0]} to ${labels.at(-1)})` : `(${labels[0]})`)}`, bytes(versions), s.dim("marmotte-cli ai prune")]);
  }
  for (const c of aiCaches) {
    rows.push([`${c.ruleName}${c.safety === "safe" ? "" : " " + s.warn("caution")}`, bytes(c.sizeBytes), s.dim(`marmotte-cli clean ${quote(tilde(c.path, home))}`)]);
  }
  if (rows.length) {
    ctx.out();
    ctx.out(s.bold("Can be freed"));
    table(rows, [1]).forEach((l) => ctx.out("  " + l));
    for (const c of aiCaches.filter((c) => c.safety !== "safe")) ctx.out(s.dim(`  ${c.ruleName}: ${c.hint}`));
  }
  if (report.conversations.length) {
    ctx.out();
    ctx.out(`${s.bold("Conversations")} ${s.dim("(shown, never removed: your history, and Claude Code keeps its memory there)")}`);
    const conv = report.conversations.map((c) => [
      c.tool,
      bytes(c.sizeBytes),
      s.dim(c.sessions == null ? "" : `${c.sessions} sessions${c.keepDays ? `, ${c.older} older than ${c.keepDays} days (cleanupPeriodDays)` : ""}`),
    ]);
    table(conv, [1]).forEach((l) => ctx.out("  " + l));
  }
}

/** What belongs to no project: shared caches, Docker, old toolchains. */
export async function pantry(ctx: Ctx, dirs: string[]): Promise<void> {
  const o = await overview(ctx, dirs, true);
  if (ctx.flags.json) return json(ctx, { roots: o.roots, caches: o.caches, docker: o.dockerPantry, toolchains: o.toolchains });
  const { s } = ctx;
  const home = ctx.engine.sys.home;
  const rows: [number, string[]][] = [
    ...o.caches.map((c): [number, string[]] => [c.sizeBytes, [`${c.ruleName}${c.safety === "safe" ? "" : " " + s.warn("caution")}`, bytes(c.sizeBytes), s.dim(`marmotte-cli clean ${quote(tilde(c.path, home))}`)]]),
    ...o.dockerPantry.map((d): [number, string[]] => [d.reclaimableBytes, [d.id === "build-cache" ? "Docker: build cache" : "Docker: unused images", bytes(d.reclaimableBytes), s.dim("in the app, or docker system prune")]]),
    ...o.toolchains.map((t): [number, string[]] => [t.sizeBytes, [`${t.label} (${t.manager})`, bytes(t.sizeBytes), s.dim("in the app")]]),
  ];
  if (!rows.length) {
    ctx.out("The Pantry is empty.");
    return;
  }
  const total = rows.reduce((n, [b]) => n + b, 0);
  ctx.out(`${s.bold(bytes(total))} in the Pantry ${s.dim("(caches, Docker, tool versions no project here uses)")}`);
  ctx.out();
  table(rows.sort((a, b) => b[0] - a[0]).map(([, r]) => r), [1]).forEach((l) => ctx.out("  " + l));
}

/** The projects asleep, with what they freed and how they wake up. */
export async function asleep(ctx: Ctx): Promise<void> {
  const records = (await ctx.engine.burrow()).records;
  if (ctx.flags.json) return json(ctx, records);
  const { s } = ctx;
  if (!records.length) {
    ctx.out("No project asleep.");
    return;
  }
  const home = ctx.engine.sys.home;
  const rows = records
    .sort((a, b) => b.sleptAt - a.sleptAt)
    .map((r) => [s.bold(r.name), bytes(r.freedBytes), s.dim(`asleep ${ago(r.sleptAt)}`), s.dim(tilde(r.project, home))]);
  table(rows, [1]).forEach((l) => ctx.out("  " + l));
  ctx.out();
  ctx.out(s.dim("Wake one up: marmotte-cli wake <name>   Put its folders back from the Trash: marmotte-cli undo <name>"));
}
