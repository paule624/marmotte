import type { Project } from "./api";
import { ago, bytes, color, daysAgo } from "./format";
import { Marmot, type Mood } from "./Marmot";

interface Props {
  p: Project;
  root: string;
  ready: boolean;
  busy: boolean;
  disabled: boolean;
  onSleep: (p: Project) => void;
  onReveal: (path: string) => void;
}

export function ProjectCard({ p, root, ready, busy, disabled, onSleep, onReveal }: Props) {
  const days = daysAgo(p.lastActivity) ?? 0;
  const mood: Mood = ready ? "drowsy" : "awake";
  const parts = groupBy(p.findings.map((f) => ({ key: f.ruleName, bytes: f.sizeBytes })))
    .map(({ key, count, bytes }) => ({ name: key, count, bytes }));
  const wake = groupBy(p.wake.map((c) => ({ key: c.run, bytes: 0 }))).map(({ key, count }) => ({ run: key, count }));
  const rel = p.root.startsWith(root) ? p.root.slice(root.length).replace(/^\//, "") : p.root;
  return (
    <article className={`card ${ready ? "ready" : ""} ${busy ? "leaving" : ""}`}>
      <header>
        <Marmot mood={mood} size={52} />
        <div className="card-title">
          <h3 title={p.root} onDoubleClick={() => onReveal(p.root)}>{p.name}</h3>
          {p.worktreeOf
            ? <div className="small ellipsis worktree" title={rel}>Worktree of {p.worktreeOf}</div>
            : rel !== p.name && <div className="muted small ellipsis">{rel}</div>}
        </div>
      </header>
      <div className="weight">{bytes(p.totalBytes)}</div>
      <div className="stack">
        {p.ecosystems.map((e) => (
          <span key={e} className="eco"><i style={{ background: color(e) }} />{e}</span>
        ))}
      </div>
      <ul className="parts">
        {parts.slice(0, 3).map((g) => (
          <li key={g.name}>
            <span className="ellipsis">{g.name}{g.count > 1 && <span className="count"> ×{g.count}</span>}</span>
            <span>{bytes(g.bytes)}</span>
          </li>
        ))}
        {parts.length > 3 && <li className="more">+ {parts.length - 3} more</li>}
      </ul>
      <footer>
        <div className="meta small">
          <span className={ready ? "sleepy-text" : "muted"}>
            {p.isGit ? "Last commit " : "Modified "}{ago(p.lastActivity)}{days >= 365 && " · cobwebs"}
          </span>
          <span className="muted ellipsis" title={p.wake.map((c) => `${c.run}  (${c.cwd})`).join("\n")}>
            Wakes with {wake.length ? wake.map((w, i) => (
              <span key={w.run}>{i > 0 && ", "}<code>{w.run}</code>{w.count > 1 && ` ×${w.count}`}</span>
            )) : "nothing to run"}
          </span>
        </div>
        <button className="sleep" disabled={disabled} onClick={() => onSleep(p)}>
          {busy ? "Tucking in…" : "Put to sleep"}
        </button>
      </footer>
    </article>
  );
}

/** Merge entries with the same key, biggest first. */
function groupBy(items: { key: string; bytes: number }[]) {
  const m = new Map<string, { key: string; count: number; bytes: number }>();
  for (const it of items) {
    const g = m.get(it.key) ?? { key: it.key, count: 0, bytes: 0 };
    g.count++;
    g.bytes += it.bytes;
    m.set(it.key, g);
  }
  return [...m.values()].sort((a, b) => b.bytes - a.bytes);
}
