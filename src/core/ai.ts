/**
 * What AI assistants and coding agents take on disk: a total per tool, the old Claude Code
 * versions its installer leaves behind, and their conversations (shown, never removed: they are
 * history, and Claude Code keeps its memory in the same folder). Their caches and models are
 * Recipes in `rules/ai.toml`, emptied like any other cache.
 */
import { now, path, type Sys } from "./sys";

/** Below this, a tool or a history is not worth a line. */
const MIN_BYTES = 1_000_000;

export interface AiTool {
  name: string;
  /** The folders counted for it that exist on this machine. */
  paths: string[];
  sizeBytes: number;
}

/** An old version of a tool that installs one file or folder per version. */
export interface AiVersion {
  /** `claude-code:<path>`. */
  id: string;
  tool: string;
  /** "2.1.332". */
  label: string;
  path: string;
  sizeBytes: number;
}

export interface AiConversations {
  tool: string;
  path: string;
  sizeBytes: number;
  /** Number of sessions, when the tool keeps one file per session. */
  sessions: number | null;
  /** How long the tool keeps them before it deletes them itself (Claude Code: `cleanupPeriodDays`). */
  keepDays: number | null;
  /** Sessions not touched for more than `keepDays`. */
  older: number | null;
}

export interface AiReport {
  tools: AiTool[];
  totalBytes: number;
  versions: AiVersion[];
  conversations: AiConversations[];
}

/** Every folder a tool writes to, per OS. Only those that exist are counted. */
export function aiToolDirs(sys: Sys): { name: string; dirs: string[] }[] {
  const h = (p: string) => path.join(sys.home, p);
  const appData = (name: string) =>
    sys.os === "macos" ? h(`Library/Application Support/${name}`) : sys.os === "windows" ? h(`AppData/Roaming/${name}`) : h(`.config/${name}`);
  return [
    { name: "Claude Code", dirs: [h(".claude"), h(".local/share/claude")] },
    { name: "Claude Desktop", dirs: [appData("Claude")] },
    { name: "Cursor", dirs: [h(".cursor"), appData("Cursor")] },
    { name: "Codex", dirs: [h(".codex")] },
    { name: "Gemini CLI / Antigravity", dirs: [h(".gemini")] },
    { name: "Ollama", dirs: [h(".ollama")] },
    { name: "LM Studio", dirs: [h(".lmstudio"), h(".cache/lm-studio")] },
    { name: "Hugging Face", dirs: [h(".cache/huggingface")] },
  ];
}

/** The size of each tool installed here, biggest first. */
export async function aiTools(sys: Sys): Promise<AiTool[]> {
  const tools = aiToolDirs(sys);
  const all = tools.flatMap((t) => t.dirs);
  const stats = await sys.stat(all);
  const present = all.filter((_, i) => stats[i]?.kind === "dir");
  const sizes = await sys.dirSize(present);
  const size = new Map(present.map((p, i) => [p, sizes[i] ?? 0]));
  return tools
    .map((t) => {
      const paths = t.dirs.filter((d) => size.has(d));
      return { name: t.name, paths, sizeBytes: paths.reduce((s, p) => s + (size.get(p) ?? 0), 0) };
    })
    .filter((t) => t.paths.length && t.sizeBytes >= MIN_BYTES)
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
}

type Version = [number, number, number];
const parseVersion = (v: string): Version | null => {
  const m = v.trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const cmp = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** Where Claude Code's native installer keeps one file per version (`~/.local/bin/claude` points to one). */
export function claudeCodeVersionsDir(sys: Sys): string {
  return path.join(sys.home, ".local/share/claude/versions");
}

/**
 * The versions in use: what `claude --version` runs and what `~/.local/bin/claude` points to.
 * Null when neither could be read: the caller then keeps more, to be safe.
 */
async function claudeCodeInUse(sys: Sys): Promise<Set<string> | null> {
  if (sys.os === "windows") return null;
  const used = new Set<string>();
  const v = await sys.run("claude --version");
  const fromVersion = v.ok ? v.output.match(/\b(\d+\.\d+\.\d+)\b/)?.[1] : undefined;
  if (fromVersion) used.add(fromVersion);
  const link = await sys.run(`readlink '${path.join(sys.home, ".local/bin/claude").replace(/'/g, "")}'`);
  const target = link.ok ? path.name(link.output.trim()) : "";
  if (parseVersion(target)) used.add(target);
  return used.size ? used : null;
}

/**
 * Claude Code versions nobody runs any more. The newest is always kept, and so is the one in use
 * (a pinned older version, or one the updater has not switched from yet). If the one in use
 * cannot be found, the two newest are kept.
 */
export async function oldClaudeCodeVersions(sys: Sys): Promise<AiVersion[]> {
  const dir = claudeCodeVersionsDir(sys);
  const [entries] = await sys.list([dir]);
  const versions = (entries ?? [])
    .filter((e) => e.kind !== "symlink")
    .map((e) => ({ name: e.name, v: parseVersion(e.name) }))
    .filter((x): x is { name: string; v: Version } => x.v !== null)
    .sort((a, b) => cmp(b.v, a.v));
  if (versions.length < 2) return [];
  const inUse = await claudeCodeInUse(sys);
  const keep = new Set(versions.slice(0, inUse ? 1 : 2).map((x) => x.name));
  for (const name of inUse ?? []) keep.add(name);
  const old = versions.filter((x) => !keep.has(x.name));
  const paths = old.map((x) => path.join(dir, x.name));
  const sizes = await sys.dirSize(paths);
  return old.map((x, i) => ({
    id: `claude-code:${paths[i]}`,
    tool: "Claude Code",
    label: x.name,
    path: paths[i],
    sizeBytes: sizes[i] ?? 0,
  }));
}

/** Check again, then move an old Claude Code version to the Trash (or delete it). */
export async function removeAiVersion(sys: Sys, id: string, permanent: boolean): Promise<AiVersion> {
  if (!id.startsWith("claude-code:")) throw new Error("not a Claude Code version");
  const p = id.slice("claude-code:".length);
  if (path.parent(p) !== claudeCodeVersionsDir(sys)) throw new Error("not in Claude Code's versions folder");
  const item = (await oldClaudeCodeVersions(sys)).find((v) => v.id === id);
  if (!item) throw new Error("this Claude Code version is the newest, in use, or gone");
  await sys.remove(p, permanent, `Claude Code ${item.label}`);
  return item;
}

/** Claude Code's `cleanupPeriodDays` (30 when unset, as documented). */
async function claudeCleanupDays(sys: Sys): Promise<number> {
  const text = await sys.readText(path.join(sys.home, ".claude/settings.json"));
  try {
    const n = Number((JSON.parse(text ?? "{}") as { cleanupPeriodDays?: unknown }).cleanupPeriodDays);
    return Number.isFinite(n) && n > 0 ? n : 30;
  } catch {
    return 30;
  }
}

/** Claude Code's conversations: one `.jsonl` per session, in one folder per project. */
async function claudeConversations(sys: Sys): Promise<AiConversations | null> {
  const root = path.join(sys.home, ".claude/projects");
  const [projects] = await sys.list([root]);
  if (!projects) return null;
  const dirs = projects.filter((e) => e.kind === "dir").map((e) => path.join(root, e.name));
  const listings = dirs.length ? await sys.list(dirs, { details: true }) : [];
  const keepDays = await claudeCleanupDays(sys);
  const limit = now() - keepDays * 86_400;
  let sessions = 0;
  let older = 0;
  for (const files of listings) {
    for (const f of files ?? []) {
      if (f.kind !== "file" || !f.name.endsWith(".jsonl")) continue;
      sessions++;
      if (f.mtime !== undefined && f.mtime < limit) older++;
    }
  }
  const [sizeBytes] = await sys.dirSize([root]);
  return { tool: "Claude Code", path: root, sizeBytes: sizeBytes ?? 0, sessions, keepDays, older };
}

/** Conversations of tools that keep no simple one-file-per-session layout: size only. */
const SIZE_ONLY = [
  { tool: "Codex", rel: ".codex/sessions" },
  { tool: "Antigravity", rel: ".gemini/antigravity/conversations" },
];

export async function aiConversations(sys: Sys): Promise<AiConversations[]> {
  const out: AiConversations[] = [];
  const claude = await claudeConversations(sys);
  if (claude && claude.sizeBytes >= MIN_BYTES) out.push(claude);
  const paths = SIZE_ONLY.map((x) => path.join(sys.home, x.rel));
  const stats = await sys.stat(paths);
  const present = SIZE_ONLY.map((x, i) => ({ ...x, p: paths[i] })).filter((_, i) => stats[i]?.kind === "dir");
  const sizes = await sys.dirSize(present.map((x) => x.p));
  present.forEach((x, i) => {
    if (sizes[i] >= MIN_BYTES) out.push({ tool: x.tool, path: x.p, sizeBytes: sizes[i], sessions: null, keepDays: null, older: null });
  });
  return out.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

/** Everything the AI tab shows, except the caches (scanned with the other Recipes). */
export async function aiReport(sys: Sys): Promise<AiReport> {
  const [tools, versions, conversations] = await Promise.all([aiTools(sys), oldClaudeCodeVersions(sys), aiConversations(sys)]);
  return { tools, totalBytes: tools.reduce((s, t) => s + t.sizeBytes, 0), versions, conversations };
}
