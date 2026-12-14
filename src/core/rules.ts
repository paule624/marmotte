import { parse } from "smol-toml";
import projectsToml from "../../rules/projects.toml?raw";
import cachesToml from "../../rules/caches.toml?raw";
import aiToml from "../../rules/ai.toml?raw";
import { path, type Sys } from "./sys";

export type Safety = "safe" | "caution";

/** Where a shared cache is shown: the Pantry, or the AI tab (assistants, models, agents). */
export type Section = "pantry" | "ai";

/** One way to bring a Leftover back. The first step whose `if` file exists wins. */
export interface WakeStep {
  /**
   * A file looked up from the Leftover's folder up to the project root (e.g. a lockfile). The
   * command runs where it is found. No `if`: always applies, runs next to the Leftover.
   */
  if?: string;
  run: string;
  /** The same in PowerShell, when `run` only works in a Unix shell (`&&`, `bin/`). */
  windows?: string;
}

export interface ProjectRule {
  id: string;
  name: string;
  ecosystem: string;
  dir: string;
  markers: string[];
  innerMarkers: string[];
  safety: Safety;
  /** How to bring it back. Empty: it rebuilds itself on the next build. */
  wake: WakeStep[];
}

export interface CacheRule {
  id: string;
  name: string;
  ecosystem: string;
  paths: string[];
  os: string[];
  safety: Safety;
  regenerate: string;
  section: Section;
}

export interface Rules {
  projects: ProjectRule[];
  caches: CacheRule[];
}

/** Built-in Recipes. Add a file here when you add one to `/rules`. */
const BUILTIN = [projectsToml, cachesToml, aiToml];

type Raw = Record<string, unknown>;
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

export function parseRules(sources: string[]): Rules {
  const all: Rules = { projects: [], caches: [] };
  for (const src of sources) {
    const doc = parse(src) as { project?: Raw[]; cache?: Raw[] };
    for (const r of doc.project ?? []) {
      all.projects.push({
        id: String(r.id),
        name: String(r.name),
        ecosystem: String(r.ecosystem),
        dir: String(r.dir),
        markers: strs(r.markers),
        innerMarkers: strs(r.inner_markers),
        safety: r.safety as Safety,
        wake: ((r.wake as Raw[] | undefined) ?? []).map((w) => ({
          ...(w.if ? { if: String(w.if) } : {}),
          run: String(w.run),
          ...(w.windows ? { windows: String(w.windows) } : {}),
        })),
      });
    }
    for (const r of doc.cache ?? []) {
      all.caches.push({
        id: String(r.id),
        name: String(r.name),
        ecosystem: String(r.ecosystem),
        paths: strs(r.paths),
        os: strs(r.os),
        safety: r.safety as Safety,
        regenerate: String(r.regenerate),
        section: (r.section ?? "pantry") as Section,
      });
    }
  }
  const seen = new Set<string>();
  for (const id of [...all.projects, ...all.caches].map((r) => r.id)) {
    if (seen.has(id)) throw new Error(`duplicate recipe id: ${id}`);
    seen.add(id);
  }
  for (const r of [...all.projects, ...all.caches]) {
    if (r.safety !== "safe" && r.safety !== "caution") throw new Error(`invalid safety in recipe ${r.id}`);
  }
  for (const r of all.caches) {
    if (r.section !== "pantry" && r.section !== "ai") throw new Error(`invalid section in recipe ${r.id}`);
  }
  return all;
}

let builtin: Rules | null = null;
/** The Recipes shipped with Marmotte. */
export function builtinRules(): Rules {
  return (builtin ??= parseRules(BUILTIN));
}

/** `marker` is either an exact file name or `*.ext`. */
function hasMarker(entries: string[], marker: string): boolean {
  return marker.startsWith("*.")
    ? entries.some((e) => e.endsWith(marker.slice(1)))
    : entries.includes(marker);
}

/**
 * The project rule that the folder `dir` matches, if any. `parentEntries` and `ownEntries` are
 * the names in its parent and in itself (the caller lists them, so a whole walk costs one round
 * trip per level).
 */
export function matchProjectDir(
  rules: Rules,
  dir: string,
  parentEntries: string[],
  ownEntries: () => string[] | null,
): ProjectRule | undefined {
  const name = path.name(dir);
  return rules.projects
    .filter((r) => dirMatches(r.dir, name))
    .find((r) => {
      const outer = r.markers.length === 0 || r.markers.some((m) => hasMarker(parentEntries, m));
      if (!outer) return false;
      if (r.innerMarkers.length === 0) return true;
      const own = ownEntries();
      return own !== null && r.innerMarkers.some((m) => hasMarker(own, m));
    });
}

/** `dir` is an exact folder name, or `*suffix` ("*Previews.lrdata"). */
export function dirMatches(ruleDir: string, name: string): boolean {
  return ruleDir.startsWith("*") ? name.endsWith(ruleDir.slice(1)) : ruleDir === name;
}

/** Can some project rule match a folder with this name? */
export function dirMatcher(rules: Rules): (name: string) => boolean {
  const exact = new Set(rules.projects.filter((r) => !r.dir.startsWith("*")).map((r) => r.dir));
  const suffixes = rules.projects.filter((r) => r.dir.startsWith("*")).map((r) => r.dir.slice(1));
  return (name) => exact.has(name) || suffixes.some((s) => name.endsWith(s));
}

/** Does a rule for `dir` need to look inside it? */
export function needsInnerLook(rules: Rules, name: string): boolean {
  return rules.projects.some((r) => dirMatches(r.dir, name) && r.innerMarkers.length > 0);
}

/** Cache rules that apply to this OS, with `~` expanded. */
export function cachesForOs(rules: Rules, sys: Sys): { rule: CacheRule; paths: string[] }[] {
  return rules.caches
    .filter((r) => r.os.length === 0 || r.os.includes(sys.os))
    .map((rule) => ({ rule, paths: rule.paths.map((p) => expandHome(sys, p)) }));
}

export function expandHome(sys: Sys, p: string): string {
  return p.startsWith("~/") ? path.join(sys.home, p.slice(2)) : p;
}
