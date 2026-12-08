import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { mockReport } from "./mock";

export type Safety = "safe" | "caution";

export interface Finding {
  path: string;
  kind: "project" | "cache";
  ruleId: string;
  ruleName: string;
  ecosystem: string;
  safety: Safety;
  regenerate: string;
  project: string;
  sizeBytes: number;
  lastModified: number | null;
}

export interface ScanReport {
  root: string;
  findings: Finding[];
  totalBytes: number;
  dirsVisited: number;
}

export interface CleanOutcome {
  path: string;
  ok: boolean;
  error: string | null;
}

/** False when the UI runs in a plain browser (`pnpm dev`): we then use fake data. */
export const inTauri = "__TAURI_INTERNALS__" in window;

export async function defaultRoot(): Promise<string> {
  if (!inTauri) return "/Users/demo";
  return (await invoke<string | null>("default_root")) ?? "/";
}

export async function pickFolder(): Promise<string | null> {
  if (!inTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false });
  return typeof picked === "string" ? picked : null;
}

export async function scan(
  root: string,
  includeCaches: boolean,
  onProgress: (dirs: number) => void,
): Promise<ScanReport> {
  if (!inTauri) {
    await new Promise((r) => setTimeout(r, 600));
    return mockReport(root, includeCaches);
  }
  const unlisten = await listen<number>("scan-progress", (e) => onProgress(e.payload));
  try {
    return await invoke<ScanReport>("scan", { root, includeCaches });
  } finally {
    unlisten();
  }
}

export async function cleanPaths(paths: string[], permanent: boolean): Promise<CleanOutcome[]> {
  if (!inTauri) return paths.map((path) => ({ path, ok: true, error: null }));
  return invoke<CleanOutcome[]>("clean_paths", { paths, permanent });
}

export async function reveal(path: string) {
  if (!inTauri) return;
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  await revealItemInDir(path);
}
