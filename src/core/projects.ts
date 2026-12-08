import { footprints, type DockerFootprint } from "./docker";
import type { Finding } from "./scan";
import { path, type Sys } from "./sys";

/** A project that holds Leftovers: a git repository, or else the folder right above them. */
export interface Project {
  root: string;
  name: string;
  isGit: boolean;
  /** For a git worktree (`.git` is a file), the name of the repository it belongs to. */
  worktreeOf: string | null;
  /** Last commit or checkout if it is a git repository, else the folder's own date. Seconds. */
  lastActivity: number | null;
  ecosystems: string[];
  findings: Finding[];
  /** Docker images built for this project, if it has a compose file. */
  docker: DockerFootprint | null;
  /** Leftovers plus Docker images. */
  totalBytes: number;
}

const bySize = (a: Project, b: Project) => b.totalBytes - a.totalBytes;

/** Group project Leftovers by project, most bytes first. Cache findings are left out. */
export async function groupProjects(sys: Sys, findings: Finding[], scanRoot: string): Promise<Project[]> {
  const byRoot = new Map<string, Finding[]>();
  for (const f of findings.filter((f) => f.kind === "project")) {
    const root = await projectRoot(sys, f.project, scanRoot);
    byRoot.set(root, [...(byRoot.get(root) ?? []), f]);
  }
  const projects: Project[] = [];
  for (const [root, fs] of byRoot) {
    const [dotgit] = await sys.stat([path.join(root, ".git")]);
    const isGit = dotgit !== null;
    projects.push({
      root,
      name: PROJECT_BUNDLES.reduce((n, ext) => n.replace(ext, ""), path.name(root)) || root,
      isGit,
      worktreeOf: dotgit?.kind === "file" ? await worktreeOf(sys, root) : null,
      lastActivity: await lastActivity(sys, root, isGit),
      ecosystems: [...new Set(fs.map((f) => f.ecosystem))].sort(),
      findings: fs,
      docker: null,
      totalBytes: fs.reduce((s, f) => s + f.sizeBytes, 0),
    });
  }
  return projects.sort(bySize);
}

/**
 * Ask Docker which images belong to these projects (two `docker` calls in all; nothing happens
 * if Docker is missing or stopped).
 */
export async function attachDocker(sys: Sys, projects: Project[]): Promise<Project[]> {
  const found = await footprints(sys, projects.map((p) => p.root));
  for (const p of projects) {
    const f = found.get(p.root);
    if (!f) continue;
    p.totalBytes += f.totalBytes;
    if (!p.ecosystems.includes("Docker")) p.ecosystems.push("Docker");
    p.docker = f;
  }
  return projects.sort(bySize);
}

/** Folders that are one project for their app, whatever they hold (a Final Cut Pro library). */
const PROJECT_BUNDLES = [".fcpbundle"];

/**
 * The nearest folder at or above `dir` (and not above `scanRoot`) that is an app bundle such as
 * a Final Cut Pro library, or else a git repository, or else `dir` itself.
 */
export async function projectRoot(sys: Sys, dir: string, scanRoot: string): Promise<string> {
  const chain: string[] = [];
  for (let d = dir; ; d = path.parent(d)) {
    chain.push(d);
    if (d === scanRoot || d === "/" || d === "") break;
  }
  const bundle = chain.find((d) => PROJECT_BUNDLES.some((ext) => d.endsWith(ext)));
  if (bundle) return bundle;
  const stats = await sys.stat(chain.map((d) => path.join(d, ".git")));
  const i = stats.findIndex((s) => s !== null);
  return i >= 0 ? chain[i] : dir;
}

async function lastActivity(sys: Sys, root: string, isGit: boolean): Promise<number | null> {
  // .git/logs/HEAD moves on every commit, checkout, pull or rebase.
  const [head, own] = await sys.stat([path.join(root, ".git/logs/HEAD"), root]);
  return (isGit ? head?.mtime : undefined) ?? own?.mtime ?? null;
}

/** A worktree's `.git` is a file: `gitdir: /path/to/repo/.git/worktrees/<name>`. */
async function worktreeOf(sys: Sys, root: string): Promise<string | null> {
  const text = await sys.readText(path.join(root, ".git"));
  const gitdir = text?.trim().match(/^gitdir:\s*(.+)$/)?.[1];
  if (!gitdir) return null;
  const parts = gitdir.split("/");
  const i = parts.lastIndexOf(".git");
  return i > 0 ? parts[i - 1] : null;
}
