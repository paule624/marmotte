const units = ["B", "KB", "MB", "GB", "TB"];

export function bytes(n: number): string {
  let i = 0;
  while (n >= 1000 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 && i > 0 ? 1 : 0 })} ${units[i]}`;
}

export function daysAgo(secs: number | null): number | null {
  if (secs == null) return null;
  return Math.floor((Date.now() / 1000 - secs) / 86_400);
}

export function ago(secs: number | null): string {
  const d = daysAgo(secs);
  if (d == null) return "—";
  if (d < 1) return "today";
  if (d < 31) return `${d} day${d > 1 ? "s" : ""} ago`;
  if (d < 365) return `${Math.floor(d / 30)} month${d >= 60 ? "s" : ""} ago`;
  return `${Math.floor(d / 365)} year${d >= 730 ? "s" : ""} ago`;
}

/** Last path segments, for labels. */
export function shortPath(path: string, root: string): string {
  return path.startsWith(root) ? path.slice(root.length).replace(/^\//, "") || path : path;
}

export function date(secs: number): string {
  return new Date(secs * 1000).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

const palette: Record<string, string> = {
  JavaScript: "#e8b923",
  Rust: "#e0703a",
  Python: "#3d8fd1",
  "JVM / Android": "#4caf6a",
  Apple: "#8c7ae6",
  "Flutter / Dart": "#1fb5a8",
  ".NET": "#a35bc7",
  PHP: "#7a86d8",
  Go: "#2ab0c9",
  Elixir: "#9b59b6",
  System: "#94a3b8",
};

export function color(ecosystem: string): string {
  return palette[ecosystem] ?? "#94a3b8";
}
