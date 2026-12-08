/** What the app asks the engine for. One object per running app, around one `Sys`. */
import { clean, type CleanOutcome } from "./clean";
import { findDuplicates, removeDuplicate, type DuplicateReport } from "./duplicates";
import { dockerPantry, emptyDockerPantry, type DockerPantryItem } from "./docker";
import { attachDocker, groupProjects, type Project } from "./projects";
import { scanCaches, scanProjects, type Finding } from "./scan";
import { Burrow, sleep, wake, wakePlan, type SleepRecord, type WakeCommand } from "./sleep";
import { path, type Sys } from "./sys";
import { removeToolchain, toolchains, type ToolchainItem } from "./toolchains";

export interface ProjectView extends Project {
  wake: WakeCommand[];
}

export interface Overview {
  root: string;
  awake: ProjectView[];
  sleeping: SleepRecord[];
  caches: Finding[];
  dockerPantry: DockerPantryItem[];
  toolchains: ToolchainItem[];
  dirsVisited: number;
}

export class Engine {
  /** `.nvmrc`/`.node-version` files of the last scan, so a Node version a project needs is never removed. */
  private nodeVersionFiles: string[] = [];

  constructor(readonly sys: Sys) {}

  async burrow(): Promise<Burrow> {
    const file = path.join(this.sys.dataDir, "burrow.toml");
    // Before v0.2 the file was called dortoir.toml.
    const old = path.join(this.sys.dataDir, "dortoir.toml");
    const [cur, prev] = await this.sys.stat([file, old]);
    if (!cur && prev) await this.sys.rename(old, file);
    return Burrow.open(this.sys, file);
  }

  /** Projects that could sleep, projects asleep, and the Pantry. */
  async overview(root: string, onProgress: (dirs: number) => void = () => {}): Promise<Overview> {
    const report = await scanProjects(this.sys, root, undefined, onProgress);
    this.nodeVersionFiles = report.nodeVersionFiles;
    const projects = await attachDocker(this.sys, await groupProjects(this.sys, report.findings, root));

    // A sleeping project that has its folders back was woken by hand, or is gone: forget it.
    const burrow = await this.burrow();
    const before = burrow.records.length;
    const stats = await this.sys.stat(burrow.records.map((r) => r.project));
    burrow.records = burrow.records.filter((r, i) => stats[i] !== null && !projects.some((p) => p.root === r.project));
    if (burrow.records.length !== before) await burrow.save();

    const awake: ProjectView[] = [];
    for (const p of projects) awake.push({ ...p, wake: await wakePlan(this.sys, p) });
    const [caches, docker, tools] = await Promise.all([
      scanCaches(this.sys),
      dockerPantry(this.sys),
      toolchains(this.sys, this.nodeVersionFiles),
    ]);
    return {
      root,
      awake,
      sleeping: burrow.records,
      caches: caches.findings,
      dockerPantry: docker,
      toolchains: tools,
      dirsVisited: report.dirsVisited,
    };
  }

  /** Scan `root` again (never trust the UI with paths to delete), then put that project to sleep. */
  async sleepProject(root: string, permanent: boolean): Promise<SleepRecord> {
    const report = await scanProjects(this.sys, root);
    const projects = await attachDocker(this.sys, await groupProjects(this.sys, report.findings, path.parent(root)));
    const project = projects.find((p) => p.root === root);
    if (!project) throw new Error("nothing left to put to sleep in this project");
    return sleep(this.sys, await this.burrow(), project, permanent);
  }

  async wakeProject(root: string, onLine: (line: string) => void): Promise<void> {
    await wake(this.sys, await this.burrow(), root, onLine);
  }

  cleanCaches(paths: string[], permanent: boolean): Promise<CleanOutcome[]> {
    return clean(this.sys, paths, permanent);
  }

  emptyDocker(id: string): Promise<void> {
    return emptyDockerPantry(this.sys, id);
  }

  findDuplicates(root: string, onProgress: (files: number) => void = () => {}): Promise<DuplicateReport> {
    return findDuplicates(this.sys, root, undefined, onProgress);
  }

  removeDuplicate(keep: string, copy: string, permanent: boolean): Promise<void> {
    return removeDuplicate(this.sys, keep, copy, permanent);
  }

  removeToolchain(id: string, permanent: boolean): Promise<void> {
    return removeToolchain(this.sys, id, permanent, this.nodeVersionFiles);
  }
}
