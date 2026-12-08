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
  const rel = p.root.startsWith(root) ? p.root.slice(root.length).replace(/^\//, "") : p.root;
  return (
    <article className={`card ${ready ? "ready" : ""} ${busy ? "leaving" : ""}`}>
      <header>
        <Marmot mood={mood} size={52} />
        <div className="card-title">
          <h3 title={p.root} onDoubleClick={() => onReveal(p.root)}>{p.name}</h3>
          {rel !== p.name && <div className="muted small ellipsis">{rel}</div>}
        </div>
      </header>
      <div className="weight">{bytes(p.totalBytes)}</div>
      <div className="stack">
        {p.ecosystems.map((e) => (
          <span key={e} className="eco"><i style={{ background: color(e) }} />{e}</span>
        ))}
      </div>
      <ul className="parts">
        {p.findings.map((f) => (
          <li key={f.path} title={f.path}><span className="ellipsis">{f.ruleName}</span><span>{bytes(f.sizeBytes)}</span></li>
        ))}
      </ul>
      <footer>
        <div className="small">
          <div className={ready ? "sleepy-text" : "muted"}>
            {p.isGit ? "Last commit " : "Modified "}{ago(p.lastActivity)}
            {days >= 365 && " 🕸️"}
          </div>
          <div className="muted">
            Wake: {p.wake.length ? p.wake.map((c) => <code key={c.cwd + c.run}>{c.run}</code>) : "nothing to run"}
          </div>
        </div>
        <button className="sleep" disabled={disabled} onClick={() => onSleep(p)}>
          {busy ? "Tucking in…" : "Put to sleep"}
        </button>
      </footer>
    </article>
  );
}
