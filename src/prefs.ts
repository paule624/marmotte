/** What the app remembers between launches. Stored in the web view's localStorage, never in a project. */
import type { AutoSleep } from "./autosleep";

export interface Prefs {
  /** The folders to scan. Empty until the user picks or scans one. */
  roots: string[];
  /** Folders left alone, with everything under them. */
  ignore: string[];
  /** Once a scan has run, the app scans again at launch. */
  scanned: boolean;
  threshold: number;
  sortBy: "size" | "age";
  permanent: boolean;
  /** Projects the user wants kept awake: never "ready", never put to sleep by "Sleep all". */
  keepAwake: string[];
  autoSleep: AutoSleep;
  /** Marmotte empties what it put in the Trash after this many days; 0: never. */
  trashDays: number;
}

const KEY = "marmotte.prefs";
const defaults: Prefs = { roots: [], ignore: [], scanned: false, threshold: 90, sortBy: "size", permanent: false, keepAwake: [], autoSleep: { on: false, days: 180 }, trashDays: 30 };

export function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs> & { root?: string };
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    // Before v0.3 a single folder was kept, as `root`.
    const roots = list(saved.roots).length ? list(saved.roots) : saved.root ? [saved.root] : [];
    return {
      ...defaults,
      ...saved,
      roots,
      ignore: list(saved.ignore),
      scanned: saved.scanned ?? !!saved.root,
      keepAwake: list(saved.keepAwake),
      autoSleep: { ...defaults.autoSleep, ...(saved.autoSleep ?? {}) },
    };
  } catch {
    return { ...defaults };
  }
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage full or disabled: the app still works, it just forgets.
  }
}

/** Does a project's name, path or stack match what the user typed? Case and accents ignored. */
export function matches(query: string, fields: string[]): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = norm(query).split(/\s+/).filter(Boolean);
  const hay = norm(fields.join(" "));
  return words.every((w) => hay.includes(w));
}
