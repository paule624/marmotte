const units = ["o", "Ko", "Mo", "Go", "To"];

export function bytes(n: number): string {
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toLocaleString("fr-FR", { maximumFractionDigits: n < 10 && i > 0 ? 1 : 0 })} ${units[i]}`;
}

export function daysAgo(secs: number | null): number | null {
  if (secs == null) return null;
  return Math.floor((Date.now() / 1000 - secs) / 86_400);
}

export function ago(secs: number | null): string {
  const d = daysAgo(secs);
  if (d == null) return "—";
  if (d < 1) return "aujourd'hui";
  if (d < 31) return `il y a ${d} j`;
  if (d < 365) return `il y a ${Math.floor(d / 30)} mois`;
  return `il y a ${Math.floor(d / 365)} an${d >= 730 ? "s" : ""}`;
}

/** Last path segments, for labels. */
export function shortPath(path: string, root: string): string {
  return path.startsWith(root) ? path.slice(root.length).replace(/^\//, "") || path : path;
}

const palette: Record<string, string> = {
  JavaScript: "#f2c94c",
  Rust: "#f2994a",
  Python: "#56ccf2",
  "JVM / Android": "#6fcf97",
  Apple: "#9b8cff",
  "Flutter / Dart": "#2dd4bf",
  ".NET": "#bb6bd9",
  PHP: "#8c9eff",
  Go: "#4dd0e1",
  Elixir: "#c084fc",
  Système: "#94a3b8",
};

export function color(ecosystem: string): string {
  return palette[ecosystem] ?? "#94a3b8";
}
