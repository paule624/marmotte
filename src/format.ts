import { locale, t } from "./i18n";

export function bytes(n: number): string {
  const units = t().units;
  let i = 0;
  while (n >= 1000 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toLocaleString(locale(), { maximumFractionDigits: n < 10 && i > 0 ? 1 : 0 })} ${units[i]}`;
}

export function num(n: number): string {
  return n.toLocaleString(locale());
}

export function daysAgo(secs: number | null): number | null {
  if (secs == null) return null;
  return Math.floor((Date.now() / 1000 - secs) / 86_400);
}

export function ago(secs: number | null): string {
  const d = daysAgo(secs);
  if (d == null) return "—";
  if (d < 1) return t().today;
  if (d < 31) return t().daysAgo(d);
  if (d < 365) return t().monthsAgo(Math.floor(d / 30));
  return t().yearsAgo(Math.floor(d / 365));
}

export function date(secs: number): string {
  return new Date(secs * 1000).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
}

/** Ecosystem dots stay as small, muted markers: the only real color is the accent. */
const palette: Record<string, string> = {
  JavaScript: "#d9b44a",
  Rust: "#c9774a",
  Python: "#5b8fc7",
  "JVM / Android": "#6aa874",
  Apple: "#9a8ccf",
  "Flutter / Dart": "#4fa9a1",
  ".NET": "#a274bf",
  PHP: "#8590cf",
  Go: "#4aa9bf",
  Elixir: "#9f7ab8",
  Docker: "#4a90c2",
};

export function color(ecosystem: string): string {
  return palette[ecosystem] ?? "#a8a29a";
}

/** Merge entries with the same key, biggest first. */
export function groupBy(items: { key: string; bytes: number }[]) {
  const m = new Map<string, { key: string; count: number; bytes: number }>();
  for (const it of items) {
    const g = m.get(it.key) ?? { key: it.key, count: 0, bytes: 0 };
    g.count++;
    g.bytes += it.bytes;
    m.set(it.key, g);
  }
  return [...m.values()].sort((a, b) => b.bytes - a.bytes);
}

/** The message of an error, whatever was thrown. */
export const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * `p` relative to the scanned folder that holds it. With several folders, the folder's own name
 * comes first (`dev/app`, `Documents/thesis`) so you can tell them apart.
 */
export function shortPath(p: string, roots: string[]): string {
  const root = roots.filter((r) => p === r || p.startsWith(r.replace(/\/$/, "") + "/")).sort((a, b) => b.length - a.length)[0];
  if (!root) return p;
  const rest = p.slice(root.length).replace(/^\//, "");
  if (roots.length < 2) return rest;
  return [root.split("/").filter(Boolean).pop() ?? root, rest].filter(Boolean).join("/");
}
