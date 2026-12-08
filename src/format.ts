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

export function date(secs: number): string {
  return new Date(secs * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}
