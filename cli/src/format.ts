/** Text output for the terminal: sizes, ages, colors and aligned columns. English only. */

export function bytes(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1000 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 && i > 0 ? 1 : 0 })} ${units[i]}`;
}

export function ago(secs: number | null, now = Date.now() / 1000): string {
  if (secs == null) return "never";
  const d = Math.floor((now - secs) / 86_400);
  if (d < 1) return "today";
  if (d < 31) return `${d} day${d > 1 ? "s" : ""} ago`;
  if (d < 365) return `${Math.floor(d / 30)} month${d >= 60 ? "s" : ""} ago`;
  const y = Math.floor(d / 365);
  return `${y} year${y > 1 ? "s" : ""} ago`;
}

export interface Style {
  bold(s: string): string;
  dim(s: string): string;
  warn(s: string): string;
  ok(s: string): string;
}

const ansi = (code: number) => (s: string) => `\x1b[${code}m${s}\x1b[0m`;

/** Colors only for a terminal that wants them (NO_COLOR, FORCE_COLOR: see no-color.org). */
export function style(tty: boolean, env = process.env): Style {
  const on = env.FORCE_COLOR ? env.FORCE_COLOR !== "0" : tty && !env.NO_COLOR;
  const id = (s: string) => s;
  return on ? { bold: ansi(1), dim: ansi(2), warn: ansi(33), ok: ansi(32) } : { bold: id, dim: id, warn: id, ok: id };
}

const visible = (s: string) => s.replace(/\x1b\[\d+m/g, "").length;

/** Rows as aligned columns; `right` lists the columns to align right (sizes). */
export function table(rows: string[][], right: number[] = []): string[] {
  const widths = rows.reduce<number[]>((w, r) => r.map((c, i) => Math.max(w[i] ?? 0, visible(c))), []);
  return rows.map((r) =>
    r
      .map((c, i) => {
        const pad = " ".repeat(widths[i] - visible(c));
        return right.includes(i) ? pad + c : i === r.length - 1 ? c : c + pad;
      })
      .join("  ")
      .trimEnd(),
  );
}

/** `/Users/me/dev/app` → `~/dev/app`. */
export function tilde(p: string, home: string): string {
  return p === home ? "~" : p.startsWith(home + "/") ? "~" + p.slice(home.length) : p;
}
