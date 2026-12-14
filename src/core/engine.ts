/** What the app asks the engine for. One object per running app, around one `Sys`. */
import { check, clean, type CleanOutcome } from "./clean";
import { builtinRules } from "./rules";
import { defaultDuplicateOptions, findDuplicates, removeDuplicate, type DuplicateReport } from "./duplicates";
import { dockerPantry, emptyDockerPantry, type DockerPantryItem } from "./docker";
import { attachDocker, groupProjects, type Project } from "./projects";
import { defaultScanOptions, distinctRoots, isIgnored, scanCaches, scanProjects, type Finding } from "./scan";
import { Burrow, purgeTrash, sleep, undoSleep, wake, wakePlan, type SleepRecord, type WakeCommand } from "./sleep";
import { now, path, type Sys, toPosix } from "./sys";
import { removeToolchain, toolchains, type ToolchainItem } from "./toolchains";
import { aiReport, removeAiVersion, type AiReport } from "./ai";
import { History, type EventKind, type HistorySummary } from "./history";

export interface ProjectView extends Project {
  wake: WakeCommand[];
}

/** The AI tab: tools, old versions, conversations, and the caches of `rules/ai.toml`. */
export interface AiOverview extends AiReport {
  caches: Finding[];
}

export interface Overview {
  /** The folders scanned. */
  roots: string[];
  /** Folders left alone, with everything under them. */
  ignore: string[];
  awake: ProjectView[];
  sleeping: SleepRecord[];
  caches: Finding[];
  dockerPantry: DockerPantryItem[];
  toolchains: ToolchainItem[];
  ai: AiOverview;
  dirsVisited: number;
}

/** What putting a project to sleep would do, without doing it. */
export interface SleepPlan {
  root: string;
  name: string;
  /** Every folder, with the verdict of the safety check that runs before removal. */
  folders: { path: string; label: string; kind: string; sizeBytes: number; ok: boolean; reason: string | null }[];
  dockerImages: { name: string; sizeBytes: number }[];
  wake: WakeCommand[];
  /** What would really be freed: folders that pass the check, plus Docker images. */
  totalBytes: number;
}

export class Engine {
  /** `.nvmrc`/`.node-version` files of the last scan, so a Node version a project needs is never removed. */
  private nodeVersionFiles: string[] = [];
  /** Interpreters the virtualenvs of the last scan were built on (`home =` in pyvenv.cfg): never removed. */
  private venvHomes: string[] = [];
  /** The Pantry of the last scan, to know how big an item was once it is gone. */
  private lastPantry = { caches: [] as Finding[], docker: [] as DockerPantryItem[], tools: [] as ToolchainItem[] };

  constructor(readonly sys: Sys) {}

  async burrow(): Promise<Burrow> {
    const file = path.join(this.sys.dataDir, "burrow.toml");
    // Before v0.2 the file was called dortoir.toml.
    const old = path.join(this.sys.dataDir, "dortoir.toml");
    const [cur, prev] = await this.sys.stat([file, old]);
    if (!cur && prev) await this.sys.rename(old, file);
    return Burrow.open(this.sys, file);
  }

  /**
   * Projects that could sleep under `roots` (except `ignore`d folders), projects asleep, and the
   * Pantry. `pantry: false` skips sizing the Pantry and the AI tools (its lists come back empty):
   * the projects alone are much faster.
   */
  async overview(roots: string | string[], ignore: string[] = [], onProgress: (dirs: number) => void = () => {}, opts: { pantry?: boolean } = {}): Promise<Overview> {
    const scanned = distinctRoots(typeof roots === "string" ? [roots] : roots).filter((r) => !isIgnored(r, ignore));
    const grouped = [];
    const nodeVersionFiles: string[] = [];
    let dirsVisited = 0;
    for (const root of scanned) {
      const before = dirsVisited;
      const report = await scanProjects(this.sys, root, { ...defaultScanOptions, ignore }, (n) => onProgress(before + n));
      dirsVisited += report.dirsVisited;
      nodeVersionFiles.push(...report.nodeVersionFiles);
      grouped.push(...(await groupProjects(this.sys, report.findings, root)));
    }
    this.nodeVersionFiles = nodeVersionFiles;
    this.venvHomes = await venvHomes(this.sys, grouped.flatMap((p) => p.findings).filter((f) => f.ruleId.startsWith("python-venv")).map((f) => f.path));
    const projects = await attachDocker(this.sys, grouped);

    // A sleeping project that has its folders back was woken by hand, or is gone: forget it.
    const burrow = await this.burrow();
    const before = burrow.records.length;
    const stats = await this.sys.stat(burrow.records.map((r) => r.project));
    burrow.records = burrow.records.filter((r, i) => stats[i] !== null && !projects.some((p) => p.root === r.project));
    if (burrow.records.length !== before) await burrow.save();

    const awake: ProjectView[] = [];
    for (const p of projects) awake.push({ ...p, wake: await wakePlan(this.sys, p) });
    const [caches, docker, tools, ai] = opts.pantry === false
      ? [{ findings: [] as Finding[] }, [], [], { tools: [], totalBytes: 0, versions: [], conversations: [] } satisfies AiReport]
      : await Promise.all([
          scanCaches(this.sys),
          dockerPantry(this.sys),
          toolchains(this.sys, this.nodeVersionFiles, this.venvHomes),
          aiReport(this.sys),
        ]);
    this.lastPantry = { caches: caches.findings, docker, tools };
    return {
      roots: scanned,
      ignore,
      awake,
      sleeping: burrow.records,
      caches: caches.findings.filter((f) => f.section !== "ai"),
      dockerPantry: docker,
      toolchains: tools,
      ai: { ...ai, caches: caches.findings.filter((f) => f.section === "ai") },
      dirsVisited,
    };
  }

  /** Scan `root` again (never trust the UI with paths to delete), then put that project to sleep. */
  async sleepProject(root: string, permanent: boolean, auto = false): Promise<SleepRecord> {
    const report = await scanProjects(this.sys, root);
    const projects = await attachDocker(this.sys, await groupProjects(this.sys, report.findings, path.parent(root)));
    const project = projects.find((p) => p.root === root);
    if (!project) throw new Error("nothing left to put to sleep in this project");
    const rec = await sleep(this.sys, await this.burrow(), project, permanent);
    await this.log("sleep", rec.name, rec.freedBytes, auto);
    return rec;
  }

  async history(): Promise<History> {
    return History.open(this.sys, path.join(this.sys.dataDir, "history.toml"));
  }

  async historySummary(): Promise<HistorySummary> {
    const history = await this.history();
    try {
      await history.backfill((await this.burrow()).records);
    } catch {
      // Same as log(): the report is a bonus.
    }
    return history.summary();
  }

  private async log(kind: EventKind, name: string, bytes: number, auto = false): Promise<void> {
    try {
      await (await this.history()).add({ at: now(), kind, name, bytes, ...(auto ? { auto } : {}) });
    } catch {
      // The history is a bonus: never fail a sleep or a clean-up because of it.
    }
  }

  /** Dry run: scan the project again and check every folder, but remove nothing. */
  async planSleep(root: string): Promise<SleepPlan> {
    const report = await scanProjects(this.sys, root);
    const projects = await attachDocker(this.sys, await groupProjects(this.sys, report.findings, path.parent(root)));
    const project = projects.find((p) => p.root === root);
    if (!project) throw new Error("nothing left to put to sleep in this project");
    const folders: SleepPlan["folders"] = [];
    for (const f of project.findings) {
      let reason: string | null = null;
      try {
        await check(this.sys, builtinRules(), f.path);
      } catch (e) {
        reason = e instanceof Error ? e.message : String(e);
      }
      folders.push({ path: f.path, label: path.relative(root, f.path), kind: f.ruleName, sizeBytes: f.sizeBytes, ok: reason === null, reason });
    }
    const dockerImages = project.docker?.images.map((i) => ({ name: i.name, sizeBytes: i.sizeBytes })) ?? [];
    return {
      root,
      name: project.name,
      folders,
      dockerImages,
      wake: await wakePlan(this.sys, project),
      totalBytes: folders.filter((f) => f.ok).reduce((s, f) => s + f.sizeBytes, 0) + dockerImages.reduce((s, i) => s + i.sizeBytes, 0),
    };
  }

  async wakeProject(root: string, onLine: (line: string) => void): Promise<void> {
    const burrow = await this.burrow();
    const rec = burrow.get(root);
    await wake(this.sys, burrow, root, onLine);
    if (rec) await this.log("wake", rec.name, rec.freedBytes);
  }

  /** Put the project's folders back from the Trash: instant, nothing to reinstall. */
  async undoSleep(root: string): Promise<void> {
    const rec = await undoSleep(this.sys, await this.burrow(), root);
    await this.log("wake", rec.name, rec.freedBytes);
  }

  /** Empty from the Trash what Marmotte put there more than `days` ago. */
  async purgeTrash(days: number): Promise<number> {
    return purgeTrash(this.sys, await this.burrow(), days);
  }

  async cleanCaches(paths: string[], permanent: boolean): Promise<CleanOutcome[]> {
    const out = await clean(this.sys, paths, permanent);
    for (const o of out.filter((o) => o.ok)) {
      const f = this.lastPantry.caches.find((c) => c.path === o.path);
      await this.log("cache", f?.ruleName ?? path.name(o.path), f?.sizeBytes ?? 0);
    }
    return out;
  }

  async emptyDocker(id: string): Promise<void> {
    await emptyDockerPantry(this.sys, id);
    const d = this.lastPantry.docker.find((x) => x.id === id);
    await this.log("docker", id === "build-cache" ? "Docker build cache" : "Docker images", d?.reclaimableBytes ?? 0);
  }

  /** An old Claude Code version: checked again before it goes. */
  async removeAiVersion(id: string, permanent: boolean): Promise<void> {
    const v = await removeAiVersion(this.sys, id, permanent);
    await this.log("toolchain", `${v.tool} ${v.label}`, v.sizeBytes);
  }

  findDuplicates(roots: string[], ignore: string[] = [], onProgress: (files: number) => void = () => {}): Promise<DuplicateReport> {
    return findDuplicates(this.sys, roots, { ...defaultDuplicateOptions, ignore }, onProgress);
  }

  async removeDuplicate(keep: string, copy: string, permanent: boolean): Promise<void> {
    const [size] = await this.sys.dirSize([copy]);
    await removeDuplicate(this.sys, keep, copy, permanent);
    await this.log("duplicate", path.name(copy), size ?? 0);
  }

  async removeToolchain(id: string, permanent: boolean): Promise<void> {
    await removeToolchain(this.sys, id, permanent, this.nodeVersionFiles, this.venvHomes);
    const t = this.lastPantry.tools.find((x) => x.id === id);
    await this.log("toolchain", t ? `${t.label} (${t.manager})` : id, t?.sizeBytes ?? 0);
  }
}

/** The `home =` line of each virtualenv's pyvenv.cfg: the Python it runs on. */
async function venvHomes(sys: Sys, venvs: string[]): Promise<string[]> {
  const homes: string[] = [];
  for (const v of venvs) {
    const cfg = await sys.readText(path.join(v, "pyvenv.cfg"));
    const home = cfg?.match(/^\s*home\s*=\s*(.+)$/m)?.[1].trim();
    // `home` is the interpreter's bin folder: keep the version folder above it.
    if (home) homes.push(toPosix(home).replace(/\/bin\/?$/, ""));
  }
  return homes;
}
