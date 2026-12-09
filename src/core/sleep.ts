import { parse, stringify } from "smol-toml";
import { clean } from "./clean";
import { putToSleep } from "./docker";
import type { Project } from "./projects";
import { builtinRules, type Rules } from "./rules";
import { now, path, type Sys } from "./sys";

/** A command that brings part of a project back, and where to run it. */
export interface WakeCommand {
  cwd: string;
  run: string;
}

/** One thing that went to sleep: a folder or a Docker image. */
export interface SleptItem {
  /** "node_modules", "Next.js (.next)", "Docker image"… */
  kind: string;
  /** The folder, relative to the project, or the image name. */
  label: string;
  sizeBytes: number;
}

/** What Marmotte remembers about a sleeping project. */
export interface SleepRecord {
  project: string;
  name: string;
  ecosystems: string[];
  /** Seconds since the epoch. */
  sleptAt: number;
  freedBytes: number;
  removed: string[];
  wake: WakeCommand[];
  /** What went to sleep. Empty in records written before v0.2. */
  items: SleptItem[];
  /** Where each removed folder went in the Trash, to undo the sleep. Empty before v0.4. */
  trashed: TrashedFolder[];
}

export interface TrashedFolder {
  path: string;
  /** What `Sys.restore` needs to put it back. */
  ticket: string;
  /** When it went to the Trash, seconds. Missing before v0.5: the record's `sleptAt`. */
  at?: number;
}

/** Until when this sleep can be undone, given that Marmotte empties its Trash after `days`. */
export const undoUntil = (r: SleepRecord, days: number): number | null =>
  r.trashed.length && days > 0 ? Math.min(...r.trashed.map((t) => t.at ?? r.sleptAt)) + days * 86400 : null;

/**
 * Delete for good what this Burrow put in the Trash more than `days` ago: the space only comes
 * back once the Trash is emptied. Those sleeps can no longer be undone, only woken up.
 * Returns how many folders went.
 */
export async function purgeTrash(sys: Sys, burrow: Burrow, days: number, at = now()): Promise<number> {
  if (!(days > 0)) return 0; // 0 means never.
  let purged = 0;
  for (const r of burrow.records) {
    const keep: TrashedFolder[] = [];
    for (const t of r.trashed) {
      if (at - (t.at ?? r.sleptAt) < days * 86400) {
        keep.push(t);
        continue;
      }
      try {
        await sys.purge(t.ticket);
        purged++;
      } catch {
        keep.push(t); // Try again next time.
      }
    }
    r.trashed = keep;
  }
  if (purged) await burrow.save();
  return purged;
}

/** True when every folder of this sleep is in the Trash and Marmotte knows where. */
export const canUndo = (r: SleepRecord) => r.removed.length > 0 && r.removed.every((p) => r.trashed.some((t) => t.path === p));

const sameCmd = (a: WakeCommand, b: WakeCommand) => a.cwd === b.cwd && a.run === b.run;

/**
 * The list of sleeping projects, kept in one TOML file in the app's data folder (never inside the
 * projects, so nothing ends up in their git history).
 */
export class Burrow {
  constructor(
    private readonly sys: Sys,
    readonly file: string,
    public records: SleepRecord[] = [],
  ) {}

  static async open(sys: Sys, file: string): Promise<Burrow> {
    const text = await sys.readText(file);
    let records: SleepRecord[] = [];
    try {
      const doc = text ? (parse(text) as { sleeping?: Partial<SleepRecord>[] }) : {};
      records = (doc.sleeping ?? []).map((r) => ({
        project: String(r.project),
        name: String(r.name),
        ecosystems: r.ecosystems ?? [],
        sleptAt: Number(r.sleptAt ?? 0),
        freedBytes: Number(r.freedBytes ?? 0),
        removed: r.removed ?? [],
        wake: r.wake ?? [],
        items: (r.items ?? []).map((i) => ({ ...i, sizeBytes: Number(i.sizeBytes) })),
        trashed: (r.trashed ?? []).map((t) => ({ path: String(t.path), ticket: String(t.ticket), ...(t.at ? { at: Number(t.at) } : {}) })),
      }));
    } catch {
      // An unreadable file is treated as empty, as before.
    }
    return new Burrow(sys, file, records);
  }

  async save(): Promise<void> {
    await this.sys.writeText(this.file, stringify({ sleeping: this.records }));
  }

  get(project: string): SleepRecord | undefined {
    return this.records.find((r) => r.project === project);
  }

  forget(project: string): void {
    this.records = this.records.filter((r) => r.project !== project);
  }
}

/** The first folder from `start` up to `stop` (included) that contains `file`. */
async function findUp(sys: Sys, start: string, stop: string, file: string): Promise<string | null> {
  for (let d = start; ; d = path.parent(d)) {
    if ((await sys.stat([path.join(d, file)]))[0]) return d;
    if (d === stop || d === "/" || d === "") return null;
  }
}

/**
 * The commands that will bring `project` back, deduplicated (a pnpm monorepo gets one
 * `pnpm install` at its root, not one per package).
 */
export async function wakePlan(sys: Sys, project: Project, rules: Rules = builtinRules()): Promise<WakeCommand[]> {
  const plan: WakeCommand[] = [];
  for (const f of project.findings) {
    const rule = rules.projects.find((r) => r.id === f.ruleId);
    if (!rule) continue;
    for (const step of rule.wake) {
      const cwd = step.if ? await findUp(sys, f.project, project.root, step.if) : f.project;
      if (cwd === null) continue;
      const cmd = { cwd, run: sys.os === "windows" && step.windows ? step.windows : step.run };
      if (!plan.some((c) => sameCmd(c, cmd))) plan.push(cmd);
      break;
    }
  }
  if (project.docker) plan.push({ cwd: project.docker.dir, run: "docker compose build" });
  return plan;
}

/** Put a project to sleep: remove its Leftovers and remember how to bring them back. */
export async function sleep(
  sys: Sys,
  burrow: Burrow,
  project: Project,
  permanent: boolean,
  rules: Rules = builtinRules(),
): Promise<SleepRecord> {
  let plan = await wakePlan(sys, project, rules);
  // In the Trash: "my-app · apps › web › .next" rather than a hidden, anonymous ".next".
  const label = (p: string) => `${project.name} · ${path.relative(project.root, p).split("/").join(" › ")}`;
  const outcomes = await clean(sys, project.findings.map((f) => f.path), permanent, rules, label);
  const removed = outcomes.filter((o) => o.ok).map((o) => o.path);
  const trashedAt = now();
  const trashed = outcomes.flatMap((o) => (o.ok && o.trashed ? [{ path: o.path, ticket: o.trashed, at: trashedAt }] : []));
  const errors = outcomes.flatMap((o) => (o.error ? [o.error] : []));

  const items: SleptItem[] = project.findings
    .filter((f) => removed.includes(f.path))
    .map((f) => ({ kind: f.ruleName, label: path.relative(project.root, f.path), sizeBytes: f.sizeBytes }));
  if (project.docker) {
    try {
      await putToSleep(sys, project.docker);
      items.push(...project.docker.images.map((i) => ({ kind: "Docker image", label: i.name, sizeBytes: i.sizeBytes })));
    } catch (e) {
      errors.push(String(e instanceof Error ? e.message : e));
      plan = plan.filter((c) => c.run !== "docker compose build");
    }
  }
  if (!items.length) throw new Error(errors.join("\n") || "nothing to put to sleep");

  // A project slept twice keeps the commands and items of both naps.
  const previous = burrow.get(project.root);
  const wake = [...(previous?.wake ?? [])];
  for (const c of plan) if (!wake.some((w) => sameCmd(w, c))) wake.push(c);
  const record: SleepRecord = {
    project: project.root,
    name: project.name,
    ecosystems: project.ecosystems,
    sleptAt: now(),
    freedBytes: (previous?.freedBytes ?? 0) + items.reduce((s, i) => s + i.sizeBytes, 0),
    removed: [...(previous?.removed ?? []), ...removed],
    wake,
    items: [...(previous?.items ?? []), ...items],
    trashed: [...(previous?.trashed ?? []), ...trashed],
  };
  burrow.forget(project.root);
  burrow.records.push(record);
  await burrow.save();
  return record;
}

/**
 * Undo a sleep: put every folder back from the Trash, nothing to download or rebuild. Docker
 * images can't come back this way; `docker compose build` brings them back when needed.
 * The project leaves the Burrow only if every folder came back.
 */
export async function undoSleep(sys: Sys, burrow: Burrow, project: string): Promise<SleepRecord> {
  const record = burrow.get(project);
  if (!record) throw new Error("this project is not asleep");
  if (!canUndo(record)) throw new Error("this sleep can't be undone: wake the project up instead");
  const errors: string[] = [];
  const left: TrashedFolder[] = [];
  for (const t of record.trashed) {
    try {
      await sys.restore(t.ticket, t.path);
    } catch (e) {
      errors.push(`${path.relative(project, t.path)}: ${e instanceof Error ? e.message : e}`);
      left.push(t);
    }
  }
  if (left.length) {
    // Keep what is still in the Trash, so a second try (or a wake-up) still works.
    const back = record.trashed.filter((t) => !left.includes(t)).map((t) => t.path);
    record.removed = record.removed.filter((p) => !back.includes(p));
    record.trashed = left;
    await burrow.save();
    throw new Error(errors.join("\n"));
  }
  burrow.forget(project);
  await burrow.save();
  return record;
}

/**
 * Wake a project up: run its commands one by one, streaming their output to `onLine`. Stops at
 * the first failing command. The project leaves the Burrow only if all succeed.
 */
export async function wake(sys: Sys, burrow: Burrow, project: string, onLine: (line: string) => void): Promise<void> {
  const record = burrow.get(project);
  if (!record) throw new Error("this project is not asleep");
  for (const cmd of record.wake) {
    onLine(`$ ${cmd.run}  (${cmd.cwd})`);
    const r = await sys.run(cmd.run, cmd.cwd, onLine);
    if (!r.ok) throw new Error(`\`${cmd.run}\` failed`);
  }
  if (!record.wake.length) onLine("Nothing to run: everything rebuilds on the next build.");
  burrow.forget(project);
  await burrow.save();
}
