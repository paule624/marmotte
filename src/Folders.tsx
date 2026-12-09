import { useEffect, useRef, useState } from "react";
import { inTauri, pickFolder } from "./api";
import { t } from "./i18n";

interface Props {
  roots: string[];
  ignore: string[];
  disabled: boolean;
  /** Called with the new lists; the app scans again with them. */
  onChange: (roots: string[], ignore: string[]) => void;
}

const home = (p: string) => p.replace(/^\/(Users|home)\/[^/]+/, "~");

/** The folders Marmotte watches, and the ones it leaves alone. */
export function Folders({ roots, ignore, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  async function add(kind: "root" | "ignore") {
    const p = await pickFolder();
    if (!p) return;
    if (kind === "root" && !roots.includes(p)) onChange([...roots, p], ignore);
    if (kind === "ignore" && !ignore.includes(p)) onChange(roots, [...ignore, p]);
  }

  const label = roots.length === 1 ? home(roots[0]) : roots.length ? t().nFolders(roots.length) : "…";

  return (
    <div className="folders" ref={box}>
      <button className="folders-btn" title={roots.join("\n")} onClick={() => setOpen((o) => !o)}>
        <code>{label}</code>
        {ignore.length > 0 && <span className="muted small"> · {t().nIgnored(ignore.length)}</span>}
        <span className="caret">▾</span>
      </button>
      {open && (
        <div className="folders-panel">
          <h4>{t().watched}</h4>
          <ul>
            {roots.map((r) => (
              <li key={r}>
                <code title={r}>{home(r)}</code>
                {roots.length > 1 && (
                  <button className="link" disabled={disabled} onClick={() => onChange(roots.filter((x) => x !== r), ignore)}>{t().removeFolder}</button>
                )}
              </li>
            ))}
          </ul>
          {inTauri && <button className="link" disabled={disabled} onClick={() => add("root")}>+ {t().addFolder}</button>}

          <h4>{t().ignored}</h4>
          <p className="muted small">{t().ignoredHint}</p>
          <ul>
            {ignore.map((r) => (
              <li key={r}>
                <code title={r}>{home(r)}</code>
                <button className="link" disabled={disabled} onClick={() => onChange(roots, ignore.filter((x) => x !== r))}>{t().removeFolder}</button>
              </li>
            ))}
            {ignore.length === 0 && <li className="muted small">{t().noneIgnored}</li>}
          </ul>
          {inTauri && <button className="link" disabled={disabled} onClick={() => add("ignore")}>+ {t().ignoreFolder}</button>}
        </div>
      )}
    </div>
  );
}
