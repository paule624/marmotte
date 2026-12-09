import type { HistoryEvent, HistorySummary } from "./api";
import { ago, bytes } from "./format";
import { lang, t } from "./i18n";
import { Marmot } from "./Marmot";

const ICON: Record<HistoryEvent["kind"], string> = {
  sleep: "💤",
  wake: "☀︎",
  cache: "🧺",
  docker: "🐳",
  toolchain: "🧰",
  duplicate: "⧉",
};

function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString(lang === "fr" ? "fr-FR" : "en-US", { month: "short" });
}

/** What Marmotte has freed so far: the total, month by month, and the journal. */
export function History({ h }: { h: HistorySummary | null }) {
  if (!h || h.events.length === 0) {
    return (
      <div className="welcome">
        <Marmot mood="drowsy" size={96} />
        <p className="muted">{t().historyEmpty}</p>
      </div>
    );
  }
  const months = h.months.slice(-12);
  const max = Math.max(...months.map((m) => m.freedBytes), 1);
  return (
    <div className="history">
      <section className="summary">
        <div>
          <div className="summary-n">{bytes(h.freedBytes)}</div>
          <div className="muted">{t().historyFreed}</div>
        </div>
        <div className="history-net">
          <div className="history-net-n">{bytes(h.netBytes)}</div>
          <div className="muted small">{t().historyNet}</div>
        </div>
      </section>

      {months.length > 1 && (
        <section className="months" aria-label={t().historyByMonth}>
          {months.map((m) => (
            <div key={m.month} className="month" title={`${m.month} · ${bytes(m.freedBytes)}`}>
              <div className="bar-wrap"><div className="bar" style={{ height: `${Math.max(4, (m.freedBytes / max) * 100)}%` }} /></div>
              <span className="small muted">{monthLabel(m.month)}</span>
            </div>
          ))}
        </section>
      )}

      <ul className="journal">
        {h.events.slice(0, 100).map((e, i) => (
          <li key={`${e.at}-${i}`} className={e.kind === "wake" ? "woke" : ""}>
            <span className="journal-icon" aria-hidden>{ICON[e.kind]}</span>
            <span className="ellipsis">
              {t().historyEvent(e.kind, e.name)}
              {e.auto && <span className="muted small"> · {t().historyAuto}</span>}
            </span>
            <span className={e.kind === "wake" ? "muted" : ""}>{e.kind === "wake" ? "−" : "+"}{bytes(e.bytes)}</span>
            <span className="muted small">{ago(e.at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
