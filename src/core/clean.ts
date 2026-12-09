import { builtinRules, cachesForOs, matchProjectDir, type Rules } from "./rules";
import { isProtected } from "./protected";
import { path, type Sys } from "./sys";

export interface CleanOutcome {
  path: string;
  ok: boolean;
  error: string | null;
  /** Where it went in the Trash, to put it back (see `Sys.restore`). */
  trashed?: string | null;
}

/**
 * Remove the given folders. Each one is checked again first: it must still be a folder (not a
 * symlink) that a Recipe recognises, a project Leftover or a known cache. Anything else is
 * refused, so a bug in the UI can never turn Marmotte into `rm -rf` on an arbitrary path.
 */
export async function clean(
  sys: Sys,
  paths: string[],
  permanent: boolean,
  rules: Rules = builtinRules(),
  /** A readable name for each folder in the Trash (see `Sys.remove`). */
  label: (p: string) => string | undefined = () => undefined,
): Promise<CleanOutcome[]> {
  const out: CleanOutcome[] = [];
  for (const p of paths) {
    try {
      await check(sys, rules, p);
      const trashed = await sys.remove(p, permanent || sys.os === "android", label(p));
      out.push({ path: p, ok: true, error: null, trashed });
    } catch (e) {
      out.push({ path: p, ok: false, error: String(e instanceof Error ? e.message : e) });
    }
  }
  return out;
}

/** Throws unless `p` may be removed: the same check `clean` runs right before removing. */
export async function check(sys: Sys, rules: Rules, p: string): Promise<void> {
  const [st] = await sys.stat([p]);
  if (!st) throw new Error("not found");
  if (st.kind !== "dir") throw new Error("not a folder (or a symlink)");
  if (cachesForOs(rules, sys).some(({ paths }) => paths.includes(p))) return;
  if (isProtected(sys, p)) throw new Error("inside a tool's install folder (~/.nvm, ~/.cargo…): never touched");
  const [parentEntries, own] = await sys.list([path.parent(p), p]);
  const rule = matchProjectDir(rules, p, parentEntries?.map((e) => e.name) ?? [], () => own?.map((e) => e.name) ?? null);
  if (!rule) throw new Error("no recipe recognises this folder");
}
