import { useEffect } from "react";
import type { SleepPlan } from "./api";
import { bytes, groupBy } from "./format";
import { t } from "./i18n";

/** Above this, the confirmation says so loudly: worth a second look. */
const BIG = 5 * 1024 ** 3;

interface Props {
  /** null while the dry run is running. */
  plans: SleepPlan[] | null;
  error: string | null;
  permanent: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** What would go to sleep, checked but untouched, before anything is removed. */
export function SleepConfirm({ plans, error, permanent, onConfirm, onCancel }: Props) {
  const total = plans?.reduce((s, p) => s + p.totalBytes, 0) ?? 0;
  const refused = plans?.flatMap((p) => p.folders.filter((f) => !f.ok)) ?? [];
  // The page behind stays put while the modal is open: only the list scrolls.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>{plans && plans.length > 1 ? t().confirmMany(plans.length) : t().confirmOne(plans?.[0]?.name ?? "…")}</h2>
        {error && <pre className="error">{error}</pre>}
        {!plans && !error && <p className="muted">{t().checking}</p>}
        {plans && (
          <>
            <div className="plan-list">
              {plans.map((p) => (
                <section key={p.root}>
                  {plans.length > 1 && <h3>{p.name} <span className="muted">{bytes(p.totalBytes)}</span></h3>}
                  <ul>
                    {p.folders.map((f) => (
                      <li key={f.path} className={f.ok ? "" : "refused"} title={f.path}>
                        <code className="ellipsis">{f.label}</code>
                        <span className="muted small ellipsis">{f.ok ? f.kind : `${t().kept} : ${f.reason}`}</span>
                        <span className="size">{bytes(f.sizeBytes)}</span>
                      </li>
                    ))}
                    {p.dockerImages.map((i) => (
                      <li key={i.name}>
                        <code className="ellipsis">{i.name}</code>
                        <span className="muted small">{t().dockerImages}</span>
                        <span className="size">{bytes(i.sizeBytes)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="muted small">
                    {p.wake.length
                      ? <>{t().wakesWith} {groupBy(p.wake.map((c) => ({ key: c.run, bytes: 0 }))).map((w, i) => (
                          <span key={w.key}>{i > 0 && ", "}<code>{w.key}</code>{w.count > 1 && ` ×${w.count}`}</span>
                        ))}</>
                      : t().nothingToRun}
                  </p>
                </section>
              ))}
            </div>
            {refused.length > 0 && <p className="small muted">{t().refusedNote(refused.length)}</p>}
            <p className={`small ${total >= BIG ? "warn" : "muted"}`}>
              {total >= BIG ? t().bigWarning(bytes(total)) : null}
              {permanent ? t().willDelete : t().willTrash}
            </p>
          </>
        )}
        <footer>
          <button className="secondary" onClick={onCancel}>{t().cancelBtn}</button>
          <button className="primary" disabled={!plans || total === 0} onClick={onConfirm}>
            {t().confirmBtn(bytes(total))}
          </button>
        </footer>
      </div>
    </div>
  );
}
