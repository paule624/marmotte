import type { SleepRecord } from "./api";
import { bytes, groupBy } from "./format";
import { t } from "./i18n";
import { useScrollLock } from "./useScrollLock";

interface Props {
  record: SleepRecord;
  onConfirm: () => void;
  onCancel: () => void;
}

/** What waking a project will run and bring back, before anything starts. */
export function WakeConfirm({ record, onConfirm, onCancel }: Props) {
  useScrollLock();
  const cmds = groupBy(record.wake.map((c) => ({ key: c.run, bytes: 0 })));
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>{t().wakeConfirm(record.name)}</h2>
        <div className="plan-list">
          <section>
            {cmds.length ? (
              <>
                <p className="muted small">{t().wakeRuns}</p>
                <ul>
                  {cmds.map((c) => (
                    <li key={c.key}>
                      <code className="ellipsis">{c.key}</code>
                      <span className="muted small">{c.count > 1 ? `×${c.count}` : ""}</span>
                      <span />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted small">{t().nothingToRun}</p>
            )}
            {record.items.length > 0 && (
              <>
                <p className="muted small">{t().wakeBrings(bytes(record.freedBytes))}</p>
                <ul>
                  {record.items.map((i) => (
                    <li key={i.label}>
                      <code className="ellipsis">{i.label}</code>
                      <span className="muted small ellipsis">{i.kind}</span>
                      <span className="size">{bytes(i.sizeBytes)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
        <footer>
          <button className="secondary" onClick={onCancel}>{t().cancelBtn}</button>
          <button className="primary" onClick={onConfirm}>{t().wakeUp}</button>
        </footer>
      </div>
    </div>
  );
}
