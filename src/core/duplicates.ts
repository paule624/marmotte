/**
 * Files stored twice or more. Same size first (free), then a hash of the first 64 KB, then a
 * hash of the whole file: only files that are byte for byte identical are grouped. In each group
 * the oldest file is kept; the others are offered to the Trash.
 */
import { builtinRules, dirMatcher, type Rules } from "./rules";
import { skipWhileWalking } from "./protected";
import { defaultScanOptions, distinctRoots, isIgnored } from "./scan";
import { path, type Sys } from "./sys";

export interface DupFile {
  path: string;
  /** Seconds since the epoch. */
  mtime: number;
}

export interface DuplicateGroup {
  /** Size of one file. */
  sizeBytes: number;
  hash: string;
  /** The oldest copy: kept. */
  keep: DupFile;
  /** The other copies, oldest first. */
  copies: DupFile[];
  /** What removing the copies frees. */
  wastedBytes: number;
}

export interface DuplicateReport {
  /** The folders searched. */
  roots: string[];
  groups: DuplicateGroup[];
  wastedBytes: number;
  filesSeen: number;
}

export interface DuplicateOptions {
  /** Smaller files are ignored: not worth the time. */
  minBytes: number;
  maxDepth: number;
  /** Folders the user asked Marmotte to leave alone. */
  ignore?: string[];
}

export const defaultDuplicateOptions: DuplicateOptions = { minBytes: 1_000_000, maxDepth: 20 };

/**
 * Folders whose insides belong to an app: removing one file there would break a library (Photos,
 * Final Cut Pro, Logic, Lightroom, an .app…). They are never entered.
 */
const PACKAGE = /\.(app|bundle|framework|plugin|kext|pkg|photoslibrary|photolibrary|musiclibrary|tvlibrary|imovielibrary|fcpbundle|logicx|band|lrdata|lrlibrary|cosessiondb|aplibrary|xcodeproj|xcworkspace|xcassets|sparsebundle|vmwarevm|pvm|utm)$/i;

const PARTIAL = 64 * 1024;

/** Group items by a key, keeping only groups of two or more. */
function groupsOf<T>(items: T[], key: (t: T) => string | null): T[][] {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (k !== null) m.set(k, [...(m.get(k) ?? []), it]);
  }
  return [...m.values()].filter((g) => g.length > 1);
}

export async function findDuplicates(
  sys: Sys,
  roots: string | string[],
  opts: DuplicateOptions = defaultDuplicateOptions,
  onProgress: (files: number) => void = () => {},
  rules: Rules = builtinRules(),
): Promise<DuplicateReport> {
  const isLeftover = dirMatcher(rules);
  const skip = new Set(defaultScanOptions.skipDirs);
  const files: (DupFile & { size: number; id?: string })[] = [];
  // Several folders are walked together, so a file in one and its copy in another are found.
  const searched = distinctRoots(typeof roots === "string" ? [roots] : roots).filter((r) => !isIgnored(r, opts.ignore));
  let level = searched;
  let seen = 0;

  for (let depth = 0; level.length && depth < opts.maxDepth; depth++) {
    const listings = await sys.list(level, { details: true });
    const next: string[] = [];
    level.forEach((dir, i) => {
      for (const e of listings[i] ?? []) {
        const p = path.join(dir, e.name);
        if (e.kind === "dir") {
          // Hidden folders, Leftovers (they go to sleep, not to the duplicate finder) and app packages.
          if (e.name.startsWith(".") || skip.has(e.name) || skipWhileWalking(sys, dir, e.name) || isLeftover(e.name) || PACKAGE.test(e.name) || isIgnored(p, opts.ignore)) continue;
          next.push(p);
        } else if (e.kind === "file") {
          seen++;
          if ((e.size ?? 0) >= opts.minBytes && !e.name.startsWith(".")) {
            files.push({ path: p, size: e.size ?? 0, mtime: e.mtime ?? 0, id: e.id });
          }
        }
      }
    });
    onProgress(seen);
    level = next;
  }

  // Hard links are one file under two names: keep one name per identity.
  const unique = [...new Map(files.map((f) => [f.id ?? f.path, f])).values()];
  const sameSize = groupsOf(unique, (f) => String(f.size)).flat();
  const partial = await sys.hash(sameSize.map((f) => f.path), PARTIAL);
  const samePartial = groupsOf(sameSize.map((f, i) => ({ ...f, h: partial[i] })), (f) => (f.h ? `${f.size}:${f.h}` : null)).flat();
  const full = await sys.hash(samePartial.map((f) => f.path));
  const same = groupsOf(samePartial.map((f, i) => ({ ...f, h: full[i] })), (f) => (f.h ? `${f.size}:${f.h}` : null));

  const groups: DuplicateGroup[] = same.map((g) => {
    const sorted = [...g].sort((a, b) => a.mtime - b.mtime || a.path.length - b.path.length || a.path.localeCompare(b.path));
    const [keep, ...copies] = sorted.map(({ path, mtime }) => ({ path, mtime }));
    return { sizeBytes: g[0].size, hash: g[0].h!, keep, copies, wastedBytes: g[0].size * copies.length };
  });
  groups.sort((a, b) => b.wastedBytes - a.wastedBytes);
  return { roots: searched, groups, wastedBytes: groups.reduce((s, g) => s + g.wastedBytes, 0), filesSeen: seen };
}

/**
 * Remove `copy`, a duplicate of `keep`. Both are checked again first: two different regular
 * files, still there, same size, same content. Otherwise nothing is removed.
 */
export async function removeDuplicate(sys: Sys, keep: string, copy: string, permanent: boolean): Promise<void> {
  if (keep === copy) throw new Error("a file is not its own duplicate");
  const [a, b] = await sys.list([path.parent(keep), path.parent(copy)], { details: true });
  const ka = a?.find((e) => e.name === path.name(keep));
  const kb = b?.find((e) => e.name === path.name(copy));
  if (ka?.kind !== "file" || kb?.kind !== "file") throw new Error("one of the files is gone or is not a file");
  if (ka.size !== kb.size) throw new Error("the files no longer have the same size");
  if (ka.id && ka.id === kb.id) throw new Error("these are two names for the same file: nothing to free");
  const [ha, hb] = await sys.hash([keep, copy]);
  if (!ha || ha !== hb) throw new Error("the files are no longer identical");
  await sys.remove(copy, permanent || sys.os === "android");
}
