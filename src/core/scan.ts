import {
  builtinRules, cachesForOs, dirMatcher, matchProjectDir, needsInnerLook,
  type ProjectRule, type Rules, type Safety, type Section,
} from "./rules";
import { skipWhileWalking } from "./protected";
import { path, type Sys } from "./sys";

/** One Leftover: a folder that can be removed and regenerated. */
export interface Finding {
  path: string;
  kind: "project" | "cache";
  ruleId: string;
  ruleName: string;
  ecosystem: string;
  safety: Safety;
  /** Shared caches only: shown in the Pantry or in the AI tab. */
  section?: Section;
  /** What brings it back, in words: a command, or "Rebuilds on the next build". */
  hint: string;
  /** The folder that holds it (for caches, the cache folder itself). */
  project: string;
  sizeBytes: number;
  /** Last time the project was touched, in seconds since the epoch. */
  lastModified: number | null;
}

export interface ScanReport {
  root: string;
  findings: Finding[];
  totalBytes: number;
  dirsVisited: number;
  /** Version files (`.nvmrc`, `.python-version`, `rust-toolchain.toml`…) met on the way: which tool versions are still asked for. */
  nodeVersionFiles: string[];
}

export interface ScanOptions {
  /** Folder names never entered (besides matched Leftovers). */
  skipDirs: string[];
  maxDepth: number;
  /** Folders the user asked Marmotte to leave alone, with everything under them. */
  ignore?: string[];
}

/** Is `p` one of the `ignore`d folders, or inside one? */
export function isIgnored(p: string, ignore: string[] = []): boolean {
  return ignore.some((i) => {
    const dir = i.replace(/\/+$/, "");
    return p === dir || p.startsWith(dir + "/");
  });
}

/** The folders to scan, without repeats: a folder inside another one is already covered by it. */
export function distinctRoots(roots: string[]): string[] {
  const clean = [...new Set(roots.map((r) => r.replace(/(.)\/+$/, "$1")).filter(Boolean))];
  return clean.filter((r) => !clean.some((o) => o !== r && isIgnored(r, [o])));
}

/** Files where a project says which tool version it wants: Node, Python, Rust, asdf/mise. */
export const VERSION_FILES = [".nvmrc", ".node-version", ".python-version", "rust-toolchain", "rust-toolchain.toml", ".tool-versions"];

export const defaultScanOptions: ScanOptions = {
  skipDirs: [".git", ".hg", ".svn", ".Trash", "Library", ".cache", ".local", "AppData", "$Recycle.Bin"],
  maxDepth: 12,
};

/**
 * Walk `root` and return every project Leftover under it. The walk goes one level at a time, so
 * it costs one round trip to the system per level, whatever the number of folders.
 * `onProgress` gets the number of folders visited so far.
 */
export async function scanProjects(
  sys: Sys,
  root: string,
  opts: ScanOptions = defaultScanOptions,
  onProgress: (dirs: number) => void = () => {},
  rules: Rules = builtinRules(),
): Promise<ScanReport> {
  const isCandidate = dirMatcher(rules);
  const skip = new Set(opts.skipDirs);
  const matched: { path: string; rule: ProjectRule }[] = [];
  let level = [root];
  const nodeVersionFiles: string[] = [];
  let visited = 0;

  for (let depth = 0; level.length > 0 && depth < opts.maxDepth; depth++) {
    const listings = await sys.list(level);
    visited += level.length;
    onProgress(visited);

    const candidates: { dir: string; parentEntries: string[]; skipped: boolean }[] = [];
    const next: string[] = [];
    level.forEach((dir, i) => {
      const entries = listings[i];
      if (!entries) return;
      const entryNames = entries.map((e) => e.name);
      for (const e of entries) {
        if (e.kind === "file" && VERSION_FILES.includes(e.name)) nodeVersionFiles.push(path.join(dir, e.name));
        if (e.kind !== "dir" || skipWhileWalking(sys, dir, e.name)) continue;
        const candidate = isCandidate(e.name);
        // A skipped name can still be a Leftover (Unity's `Library`), never walked into.
        if (skip.has(e.name) && !candidate) continue;
        const child = path.join(dir, e.name);
        if (isIgnored(child, opts.ignore)) continue;
        if (candidate) candidates.push({ dir: child, parentEntries: entryNames, skipped: skip.has(e.name) });
        else next.push(child);
      }
    });

    // Rules that look inside the folder (a venv has pyvenv.cfg): list those folders in one go.
    const inner = candidates.filter((c) => needsInnerLook(rules, path.name(c.dir)));
    const innerListings = new Map<string, string[] | null>();
    if (inner.length) {
      const l = await sys.list(inner.map((c) => c.dir));
      inner.forEach((c, i) => innerListings.set(c.dir, l[i]?.map((e) => e.name) ?? null));
    }
    for (const c of candidates) {
      const rule = matchProjectDir(rules, c.dir, c.parentEntries, () => innerListings.get(c.dir) ?? null);
      if (rule) matched.push({ path: c.dir, rule });
      else if (!c.skipped) next.push(c.dir);
    }
    level = next;
  }

  const sizes = await sys.dirSize(matched.map((m) => m.path));
  const projectDirs = matched.map((m) => path.parent(m.path));
  const stats = await sys.stat(projectDirs);
  const findings: Finding[] = matched.map(({ path: p, rule }, i) => ({
    path: p,
    kind: "project",
    ruleId: rule.id,
    ruleName: rule.name,
    ecosystem: rule.ecosystem,
    safety: rule.safety,
    hint: rule.wake.at(-1)?.run ?? "Rebuilds on the next build",
    project: projectDirs[i],
    sizeBytes: sizes[i],
    lastModified: stats[i]?.mtime ?? null,
  }));
  return { ...report(root, findings.filter((f) => f.sizeBytes > 0), visited), nodeVersionFiles };
}

/** Size every known global cache that exists on this machine. */
export async function scanCaches(sys: Sys, rules: Rules = builtinRules()): Promise<ScanReport> {
  const all = cachesForOs(rules, sys).flatMap(({ rule, paths }) => paths.map((p) => ({ rule, p })));
  const stats = await sys.stat(all.map((c) => c.p));
  const present = all.filter((_, i) => stats[i]?.kind === "dir");
  const presentStats = stats.filter((s) => s?.kind === "dir");
  const sizes = await sys.dirSize(present.map((c) => c.p));
  const findings: Finding[] = present.map(({ rule, p }, i) => ({
    path: p,
    kind: "cache",
    ruleId: rule.id,
    ruleName: rule.name,
    ecosystem: rule.ecosystem,
    safety: rule.safety,
    section: rule.section,
    hint: rule.regenerate,
    project: p,
    sizeBytes: sizes[i],
    lastModified: presentStats[i]?.mtime ?? null,
  }));
  return report(sys.home, findings.filter((f) => f.sizeBytes > 0), 0);
}

function report(root: string, findings: Finding[], dirsVisited: number): ScanReport {
  findings = [...findings];
  findings.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return { root, findings, totalBytes: findings.reduce((s, f) => s + f.sizeBytes, 0), dirsVisited, nodeVersionFiles: [] };
}
