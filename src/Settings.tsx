import { useEffect } from "react";
import { t } from "./i18n";
import { useScrollLock } from "./useScrollLock";

interface AutoSleep {
  on: boolean;
  days: number;
}

interface Props {
  permanent: boolean;
  onPermanent: (on: boolean) => void;
  /** The desktop app only: in the browser demo there is no Trash, no login item and nothing runs on its own. */
  desktop: boolean;
  autoSleep: AutoSleep;
  onAutoSleep: (a: AutoSleep) => void;
  trashDays: number;
  onTrashDays: (days: number) => void;
  /** Null when the system cannot open Marmotte at login. */
  atLogin: boolean | null;
  onAtLogin: (on: boolean) => void;
  onClose: () => void;
}

/** The choices made once: how things are removed, what runs on its own, launch at login. */
export function Settings(p: Props) {
  useScrollLock();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p]);

  return (
    <div className="modal-backdrop" onClick={p.onClose}>
      <div className="modal settings" role="dialog" aria-modal="true" aria-label={t().settings} onClick={(e) => e.stopPropagation()}>
        <h2>{t().settings}</h2>

        <section>
          <h3>{t().settingsRemoval}</h3>
          <label className="setting">
            <input type="checkbox" checked={p.permanent} onChange={(e) => p.onPermanent(e.target.checked)} />
            <span>{t().permanent}</span>
          </label>
          {p.desktop && !p.permanent && (
            <label className="setting">
              <span>{t().emptyTrash}</span>
              <select value={p.trashDays} onChange={(e) => p.onTrashDays(Number(e.target.value))}>
                {[7, 30, 90].map((d) => <option key={d} value={d}>{t().afterDays(d)}</option>)}
                <option value={0}>{t().never}</option>
              </select>
            </label>
          )}
        </section>

        {p.desktop && (
          <section>
            <h3>{t().settingsAuto}</h3>
            <label className="setting">
              <input type="checkbox" checked={p.autoSleep.on} onChange={(e) => p.onAutoSleep({ ...p.autoSleep, on: e.target.checked })} />
              <span>{t().autoSleep}</span>
              <select value={p.autoSleep.days} onChange={(e) => p.onAutoSleep({ ...p.autoSleep, days: Number(e.target.value) })}>
                {[90, 180, 365].map((d) => <option key={d} value={d}>{t().months(d / 30)}</option>)}
              </select>
            </label>
            {p.atLogin != null && (
              <label className="setting">
                <input type="checkbox" checked={p.atLogin} onChange={(e) => p.onAtLogin(e.target.checked)} />
                <span>{t().launchAtLogin}</span>
              </label>
            )}
          </section>
        )}

        <footer>
          <button className="primary" onClick={p.onClose}>{t().close}</button>
        </footer>
      </div>
    </div>
  );
}
