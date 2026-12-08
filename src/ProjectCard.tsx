import type { Project } from "./api";
import { ago, bytes, color, daysAgo, groupBy } from "./format";
import { t } from "./i18n";
import { Marmot } from "./Marmot";

interface Props {
  p: Project;
  root: string;
  ready: boolean;
  busy: boolean;
  /** Waiting in line to be put to sleep. */
  queued: boolean;
  onSleep: (p: Project) => void;
  onCancel: (root: string) => void;
  onReveal: (path: string) => void;
}

export function ProjectCard({ p, root, ready, busy, queued, onSleep, onCancel, onReveal }: Props) {
  const days = daysAgo(p.lastActivity) ?? 0;
  const rel = p.root.startsWith(root) ? p.root.slice(root.length).replace(/^\//, "") : p.root;
  const parts = groupBy([
    ...p.findings.map((f) => ({ key: f.ruleName, bytes: f.sizeBytes })),
    ...(p.docker?.images.map((i) => ({ key: t().dockerImages, bytes: i.sizeBytes })) ?? []),
  ]);
  const wake = groupBy(p.wake.map((c) => ({ key: c.run, bytes: 0 })));
  return (
    <article className={`card ${ready ? "ready" : ""} ${busy ? "leaving" : ""} ${queued ? "queued" : ""}`}>
      <header>
        <Marmot mood={ready ? "drowsy" : "awake"} size={48} />
        <div className="card-title">
          <h3 title={p.root} onDoubleClick={() => onReveal(p.root)}>{p.name}</h3>
          {p.worktreeOf
            ? <div className="small ellipsis muted" title={rel}>{t().worktreeOf(p.worktreeOf)}</div>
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
          <li key={g.key}>
            <span className="ellipsis">{g.key}{g.count > 1 && <span className="count"> ×{g.count}</span>}</span>
            <span>{bytes(g.bytes)}</span>
          </li>
        ))}
        {parts.length > 3 && <li className="count">{t().more(parts.length - 3)}</li>}
      </ul>
      <footer>
        <div className="meta small">
          <span className={ready ? "sleepy-text" : "muted"}>
            {p.isGit ? t().lastCommit : t().modified} {ago(p.lastActivity)}{days >= 365 && t().cobwebs}
          </span>
          <span className="muted ellipsis" title={p.wake.map((c) => `${c.run}  (${c.cwd})`).join("\n")}>
            {wake.length ? <>{t().wakesWith} {wake.map((w, i) => (
              <span key={w.key}>{i > 0 && ", "}<code>{w.key}</code>{w.count > 1 && ` ×${w.count}`}</span>
            ))}</> : t().nothingToRun}
          </span>
        </div>
        {busy ? (
          <button className="primary" disabled>{t().tuckingIn}</button>
        ) : queued ? (
          <button className="secondary" title={t().cancel} onClick={() => onCancel(p.root)}>{t().queued}</button>
        ) : (
          <button className="primary" onClick={() => onSleep(p)}>{t().putToSleep}</button>
        )}
      </footer>
    </article>
  );
}
