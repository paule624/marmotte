import { canUndo, undoUntil, type SleepRecord } from "./api";
import { bytes, date, groupBy } from "./format";
import { t } from "./i18n";
import { Marmot } from "./Marmot";
import { Reveal, RevealIcon } from "./Reveal";

interface Props {
  sleeping: SleepRecord[];
  waking: string | null;
  queued: Set<string>;
  onWake: (r: SleepRecord) => void;
  onCancel: (root: string) => void;
  onUndo: (r: SleepRecord) => void;
  /** Marmotte empties its Trash after this many days (0: never). */
  trashDays: number;
}

/** Sleeping projects, each with what went to sleep and how it wakes up. */
export function Burrow({ sleeping, waking, queued, onWake, onCancel, onUndo, trashDays }: Props) {
  if (!sleeping.length) {
    return (
      <div className="empty-state">
        <Marmot mood="asleep" size={120} />
        <p className="muted">{t().burrowEmpty}</p>
      </div>
    );
  }
  return (
    <div className="burrow">
      {sleeping.map((r) => {
        const items = groupBy(r.items.map((i) => ({ key: i.kind, bytes: i.sizeBytes })));
        const wake = groupBy(r.wake.map((c) => ({ key: c.run, bytes: 0 })));
        return (
          <article key={r.project} className={`card asleep ${waking === r.project ? "waking" : ""}`}>
            <header>
              <Marmot mood="asleep" size={56} />
              <div className="card-title">
                <h3 title={r.project}><Reveal path={r.project}>{r.name}</Reveal></h3>
                <div className="muted small">{t().asleepSince(date(r.sleptAt))}</div>
                {canUndo(r) && undoUntil(r, trashDays) && (
                  <div className="muted small">{t().undoUntil(date(undoUntil(r, trashDays)!))}</div>
                )}
              </div>
              <RevealIcon path={r.project} />
            </header>
            <div className="weight">{bytes(r.freedBytes)} <span className="muted freed">{t().freed}</span></div>
            {items.length ? (
              <ul className="parts">
                {items.map((g) => (
                  <li key={g.key}>
                    <span className="ellipsis">{g.key}{g.count > 1 && <span className="count"> ×{g.count}</span>}</span>
                    <span>{bytes(g.bytes)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted small">{t().oldRecord}</p>}
            <footer>
              <div className="meta small muted">
                <span className="ellipsis" title={r.wake.map((c) => `${c.run}  (${c.cwd})`).join("\n")}>
                  {wake.length ? <>{t().wakesWith} {wake.map((w, i) => (
                    <span key={w.key}>{i > 0 && ", "}<code>{w.key}</code>{w.count > 1 && ` ×${w.count}`}</span>
                  ))}</> : t().rebuilds}
                </span>
              </div>
              {waking === r.project ? (
                <button className="secondary" disabled>{t().waking}</button>
              ) : queued.has(r.project) ? (
                <button className="secondary" title={t().cancel} onClick={() => onCancel(r.project)}>{t().queued}</button>
              ) : (
                <div className="wake-actions">
                  {canUndo(r) && (
                    <button className="link small" title={t().undoSleepHint} onClick={() => onUndo(r)}>{t().undoSleep}</button>
                  )}
                  <button className="secondary" onClick={() => onWake(r)}>{t().wakeUp}</button>
                </div>
              )}
            </footer>
          </article>
        );
      })}
    </div>
  );
}
