import type { Project } from "./api";
import { ago, bytes, color, daysAgo, groupBy, shortPath } from "./format";
import { t } from "./i18n";
import { Marmot } from "./Marmot";
import { Reveal, RevealIcon } from "./Reveal";

interface Props {
  p: Project;
  /** The scanned folders, to show where the project sits. */
  roots: string[];
  ready: boolean;
  busy: boolean;
  /** Waiting in line to be put to sleep. */
  queued: boolean;
  /** The user asked to keep this project awake: it is never "ready". */
  keptAwake: boolean;
  /** Announced for automatic sleep: it goes to sleep within a day unless kept awake. */
  sleepsSoon: boolean;
  onToggleKeepAwake: (root: string) => void;
  /** Ticked, to be put to sleep with the other ticked projects. */
  selected: boolean;
  onSelect: (root: string) => void;
  onSleep: (p: Project) => void;
  onCancel: (root: string) => void;
}

export function ProjectCard({ p, roots, ready, busy, queued, keptAwake, sleepsSoon, selected, onSelect, onToggleKeepAwake, onSleep, onCancel }: Props) {
  const days = daysAgo(p.lastActivity) ?? 0;
  const rel = shortPath(p.root, roots);
  // A part found once can be shown in the Finder; one found several times shows the project.
  const firstPath = new Map<string, string>();
  for (const f of p.findings) if (!firstPath.has(f.ruleName)) firstPath.set(f.ruleName, f.path);
  const parts = groupBy([
    ...p.findings.map((f) => ({ key: f.ruleName, bytes: f.sizeBytes })),
    ...(p.docker?.images.map((i) => ({ key: t().dockerImages, bytes: i.sizeBytes })) ?? []),
  ]);
  const wake = groupBy(p.wake.map((c) => ({ key: c.run, bytes: 0 })));
  return (
    <article className={`card ${ready ? "ready" : ""} ${busy ? "leaving" : ""} ${queued ? "queued" : ""} ${selected ? "selected" : ""}`}>
      <header>
        {!busy && !queued && (
          <input type="checkbox" className="select" checked={selected} onChange={() => onSelect(p.root)}
            aria-label={t().selectProject(p.name)} title={t().selectProject(p.name)} />
        )}
        <Marmot mood={ready ? "drowsy" : "awake"} size={48} />
        <div className="card-title">
          <h3 title={p.root}><Reveal path={p.root}>{p.name}</Reveal></h3>
          {p.worktreeOf
            ? <div className="small ellipsis muted" title={rel}>{t().worktreeOf(p.worktreeOf)}</div>
            : rel !== p.name && <div className="muted small ellipsis">{rel}</div>}
        </div>
        <button className={`pin ${keptAwake ? "on" : ""}`} title={keptAwake ? t().stopKeepAwake : t().keepAwake}
          aria-pressed={keptAwake} onClick={() => onToggleKeepAwake(p.root)}>{keptAwake ? "☀︎" : "☼"}</button>
        <RevealIcon path={p.root} />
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
            <span className="ellipsis">
              {firstPath.has(g.key) ? <Reveal path={g.count > 1 ? p.root : firstPath.get(g.key)!}>{g.key}</Reveal> : g.key}
              {g.count > 1 && <span className="count"> ×{g.count}</span>}
            </span>
            <span>{bytes(g.bytes)}</span>
          </li>
        ))}
        {parts.length > 3 && <li className="count">{t().more(parts.length - 3)}</li>}
      </ul>
      <footer>
        <div className="meta small">
          <span className={ready ? "sleepy-text" : "muted"}>
            {p.isGit ? t().lastCommit : t().modified} {ago(p.lastActivity)}{days >= 365 && t().cobwebs}{keptAwake && <> · {t().keptAwake}</>}{sleepsSoon && !keptAwake && <> · {t().sleepsSoon}</>}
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
