import type { ReactNode } from "react";
import { reveal } from "./api";
import { t } from "./i18n";

/** A path you can click to see it in the Finder (or the file manager). */
export function Reveal({ path, children, className = "" }: { path: string; children: ReactNode; className?: string }) {
  return (
    <button type="button" className={`reveal ${className}`} title={`${t().showInFinder}\n${path}`} onClick={() => reveal(path)}>
      {children}
    </button>
  );
}

/** The small folder button next to a title. */
export function RevealIcon({ path }: { path: string }) {
  return (
    <button type="button" className="reveal-icon" title={`${t().showInFinder}\n${path}`} aria-label={t().showInFinder} onClick={() => reveal(path)}>
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M1.5 4.5a1 1 0 0 1 1-1h3.6l1.4 1.5h6a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
