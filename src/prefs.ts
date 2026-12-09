/** What the app remembers between launches. Stored in the web view's localStorage, never in a project. */
export interface Prefs {
  /** The folder last scanned. Empty until the first scan; once set, the app scans it again at launch. */
  root: string;
  threshold: number;
  sortBy: "size" | "age";
  permanent: boolean;
  /** Projects the user wants kept awake: never "ready", never put to sleep by "Sleep all". */
  keepAwake: string[];
}

const KEY = "marmotte.prefs";
const defaults: Prefs = { root: "", threshold: 90, sortBy: "size", permanent: false, keepAwake: [] };

export function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    return { ...defaults, ...saved, keepAwake: Array.isArray(saved.keepAwake) ? saved.keepAwake : [] };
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
