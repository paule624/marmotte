import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { mockOverview } from "./mock";

export type Safety = "safe" | "caution";

/** A Leftover: a folder a dev tool left behind (node_modules, target, a cache…). */
export interface Finding {
  path: string;
  kind: "project" | "cache";
  ruleId: string;
  ruleName: string;
  ecosystem: string;
  safety: Safety;
  hint: string;
  project: string;
  sizeBytes: number;
  lastModified: number | null;
}

export interface WakeCommand {
  cwd: string;
  run: string;
}

export interface DockerFootprint {
  composeProject: string;
  dir: string;
  images: { id: string; name: string; sizeBytes: number }[];
  totalBytes: number;
}

export interface Project {
  root: string;
  name: string;
  isGit: boolean;
  /** For a git worktree, the repository it belongs to. */
  worktreeOf: string | null;
  lastActivity: number | null;
  ecosystems: string[];
  findings: Finding[];
  docker: DockerFootprint | null;
  totalBytes: number;
  wake: WakeCommand[];
}

export interface SleptItem {
  kind: string;
  label: string;
  sizeBytes: number;
}

export interface SleepRecord {
  project: string;
  name: string;
  ecosystems: string[];
  sleptAt: number;
  freedBytes: number;
  removed: string[];
  wake: WakeCommand[];
  items: SleptItem[];
}

export interface DockerPantryItem {
  id: "build-cache" | "unused-images";
  reclaimableBytes: number;
}

export interface Overview {
  root: string;
  awake: Project[];
  sleeping: SleepRecord[];
  caches: Finding[];
  dockerPantry: DockerPantryItem[];
  dirsVisited: number;
}

export interface CleanOutcome {
  path: string;
  ok: boolean;
  error: string | null;
}

/** False when the UI runs in a plain browser (`pnpm dev`): we then use fake data. */
export const inTauri = "__TAURI_INTERNALS__" in window;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function defaultRoot(): Promise<string> {
  if (!inTauri) return "/Users/demo/dev";
  return (await invoke<string | null>("default_root")) ?? "/";
}

export async function pickFolder(): Promise<string | null> {
  if (!inTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false });
  return typeof picked === "string" ? picked : null;
}

export async function scan(root: string, onProgress: (dirs: number) => void): Promise<Overview> {
  if (!inTauri) {
    await wait(500);
    return mockOverview(root);
  }
  const unlisten = await listen<number>("scan-progress", (e) => onProgress(e.payload));
  try {
    return await invoke<Overview>("scan", { root });
  } finally {
    unlisten();
  }
}

export async function sleepProject(p: Project, permanent: boolean): Promise<SleepRecord> {
  if (!inTauri) {
    await wait(400);
    return {
      project: p.root,
      name: p.name,
      ecosystems: p.ecosystems,
      sleptAt: Math.floor(Date.now() / 1000),
      freedBytes: p.totalBytes,
      removed: p.findings.map((f) => f.path),
      wake: p.wake,
      items: [
        ...p.findings.map((f) => ({ kind: f.ruleName, label: f.path.slice(p.root.length + 1), sizeBytes: f.sizeBytes })),
        ...(p.docker?.images.map((i) => ({ kind: "Docker image", label: i.name, sizeBytes: i.sizeBytes })) ?? []),
      ],
    };
  }
  return invoke<SleepRecord>("sleep_project", { root: p.root, permanent });
}

export async function wakeProject(root: string, onLine: (line: string) => void): Promise<void> {
  if (!inTauri) {
    for (const l of ["$ pnpm install  (" + root + ")", "Lockfile is up to date, resolution step is skipped", "Packages: +1243", "Done in 14.2s"]) {
      await wait(350);
      onLine(l);
    }
    return;
  }
  const unlisten = await listen<string>("wake-log", (e) => onLine(e.payload));
  try {
    await invoke("wake_project", { root });
  } finally {
    unlisten();
  }
}

export async function cleanCaches(paths: string[], permanent: boolean): Promise<CleanOutcome[]> {
  if (!inTauri) return paths.map((path) => ({ path, ok: true, error: null }));
  return invoke<CleanOutcome[]>("clean_caches", { paths, permanent });
}

export async function emptyDocker(id: string): Promise<void> {
  if (!inTauri) {
    await wait(400);
    return;
  }
  await invoke("empty_docker", { id });
}

export async function reveal(path: string) {
  if (!inTauri) return;
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  await revealItemInDir(path);
}
