/** What the UI calls. In Tauri, the TypeScript engine (src/core) runs here, in the web view. */
import type { CleanOutcome } from "./core/clean";
import { Engine, type Overview, type ProjectView, type SleepPlan } from "./core/engine";
import type { SleepRecord } from "./core/sleep";
import { toPosix } from "./core/sys";
import type { DuplicateReport } from "./core/duplicates";
import type { HistorySummary } from "./core/history";
import { mockDuplicates, mockHistory, mockOverview } from "./mock";
import { tauriSys } from "./tauri-sys";

export type { CleanOutcome } from "./core/clean";
export type { DockerFootprint, DockerPantryItem } from "./core/docker";
export type { AiOverview, Overview, SleepPlan } from "./core/engine";
export type { AiConversations, AiTool, AiVersion } from "./core/ai";
export type { Safety } from "./core/rules";
export type { Finding } from "./core/scan";
export type { SleepRecord, SleptItem, WakeCommand } from "./core/sleep";
export { canUndo, undoUntil } from "./core/sleep";
export type { ToolchainItem } from "./core/toolchains";
export type { DuplicateGroup, DuplicateReport } from "./core/duplicates";
export type { HistoryEvent, HistorySummary } from "./core/history";
/** A project as the UI shows it: with its wake commands. */
export type Project = ProjectView;

/** False when the UI runs in a plain browser (`pnpm dev`): we then use fake data. */
export const inTauri = "__TAURI_INTERNALS__" in window;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let engine: Promise<Engine> | null = null;
const getEngine = () => (engine ??= tauriSys().then((sys) => new Engine(sys)));

export async function defaultRoot(): Promise<string> {
  if (!inTauri) return "/Users/demo/dev";
  return (await getEngine()).sys.home;
}

export async function pickFolder(): Promise<string | null> {
  if (!inTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false });
  return typeof picked === "string" ? toPosix(picked) : null;
}

export async function scan(roots: string[], ignore: string[], onProgress: (dirs: number) => void): Promise<Overview> {
  if (!inTauri) {
    await wait(500);
    return mockOverview(roots, ignore);
  }
  return (await getEngine()).overview(roots, ignore, onProgress);
}

/** Dry run: what putting `p` to sleep would remove, checked but untouched. */
export async function planSleep(p: Project): Promise<SleepPlan> {
  if (!inTauri) {
    await wait(150);
    const folders = p.findings.map((f) => ({
      path: f.path, label: f.path.slice(p.root.length + 1), kind: f.ruleName, sizeBytes: f.sizeBytes, ok: true, reason: null,
    }));
    const dockerImages = p.docker?.images.map((i) => ({ name: i.name, sizeBytes: i.sizeBytes })) ?? [];
    return { root: p.root, name: p.name, folders, dockerImages, wake: p.wake, totalBytes: p.totalBytes };
  }
  return (await getEngine()).planSleep(p.root);
}

export async function sleepProject(p: Project, permanent: boolean, auto = false): Promise<SleepRecord> {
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
      trashed: p.findings.map((f) => ({ path: f.path, ticket: `/Users/demo/.Trash/${f.path.split("/").pop()}` })),
      items: [
        ...p.findings.map((f) => ({ kind: f.ruleName, label: f.path.slice(p.root.length + 1), sizeBytes: f.sizeBytes })),
        ...(p.docker?.images.map((i) => ({ kind: "Docker image", label: i.name, sizeBytes: i.sizeBytes })) ?? []),
      ],
    };
  }
  return (await getEngine()).sleepProject(p.root, permanent, auto);
}

export async function wakeProject(root: string, onLine: (line: string) => void): Promise<void> {
  if (!inTauri) {
    for (const l of ["$ pnpm install  (" + root + ")", "Lockfile is up to date, resolution step is skipped", "Packages: +1243", "Done in 14.2s"]) {
      await wait(350);
      onLine(l);
    }
    return;
  }
  return (await getEngine()).wakeProject(root, onLine);
}

export async function undoSleep(root: string): Promise<void> {
  if (!inTauri) {
    await wait(300);
    return;
  }
  return (await getEngine()).undoSleep(root);
}

export async function purgeTrash(days: number): Promise<number> {
  if (!inTauri) return 0;
  return (await getEngine()).purgeTrash(days);
}

/** The sleeping projects as the Burrow has them now. */
export async function sleepingNow(): Promise<SleepRecord[]> {
  return (await (await getEngine()).burrow()).records;
}

export async function cleanCaches(paths: string[], permanent: boolean): Promise<CleanOutcome[]> {
  if (!inTauri) return paths.map((path) => ({ path, ok: true, error: null }));
  return (await getEngine()).cleanCaches(paths, permanent);
}

export async function emptyDocker(id: string): Promise<void> {
  if (!inTauri) return void (await wait(400));
  return (await getEngine()).emptyDocker(id);
}

export async function removeToolchain(id: string, permanent: boolean): Promise<void> {
  if (!inTauri) return void (await wait(400));
  return (await getEngine()).removeToolchain(id, permanent);
}

/** Move an old Claude Code version to the Trash (or delete it). The engine checks it again first. */
export async function removeAiVersion(id: string, permanent: boolean): Promise<void> {
  if (!inTauri) return void (await wait(400));
  return (await getEngine()).removeAiVersion(id, permanent);
}

export async function findDuplicates(roots: string[], ignore: string[], onProgress: (files: number) => void): Promise<DuplicateReport> {
  if (!inTauri) {
    for (const n of [1200, 5400, 9800]) {
      await wait(250);
      onProgress(n);
    }
    return mockDuplicates(roots);
  }
  return (await getEngine()).findDuplicates(roots, ignore, onProgress);
}

export async function removeDuplicate(keep: string, copy: string, permanent: boolean): Promise<void> {
  if (!inTauri) return void (await wait(200));
  return (await getEngine()).removeDuplicate(keep, copy, permanent);
}

/** Open a file with its default app (a video in QuickTime, a photo in Preview…). */
export async function openFile(path: string) {
  if (!inTauri) return;
  try {
    const { openPath } = await import("@tauri-apps/plugin-opener");
    await openPath(path);
  } catch (e) {
    console.error("open", path, e);
  }
}

/** Show a file or folder in the Finder. Errors go to the console: nothing to undo. */
export async function reveal(path: string) {
  if (!inTauri) return;
  try {
    const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
    await revealItemInDir(path);
  } catch (e) {
    console.error("reveal", path, e);
  }
}

/** What Marmotte has freed so far, and its journal. */
export async function history(): Promise<HistorySummary> {
  if (!inTauri) return mockHistory();
  return (await getEngine()).historySummary();
}
