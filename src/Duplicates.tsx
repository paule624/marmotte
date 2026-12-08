import { openFile, type DuplicateGroup, type DuplicateReport } from "./api";
import { bytes, date, num } from "./format";
import { t } from "./i18n";
import { Reveal } from "./Reveal";

interface Props {
  root: string;
  report: DuplicateReport | null;
  /** Files seen so far while searching, or null when not searching. */
  searching: number | null;
  /** Copies being removed. */
  removing: Set<string>;
  onSearch: () => void;
  onRemove: (g: DuplicateGroup, copies: string[]) => void;
}

const fileName = (p: string) => p.split("/").pop() ?? p;
const folder = (p: string, root: string) => {
  const dir = p.slice(0, p.lastIndexOf("/"));
  return dir.startsWith(root) ? dir.slice(root.length).replace(/^\//, "") || "." : dir;
};

/** Files stored more than once. The oldest copy is kept, the others can go to the Trash. */
export function Duplicates({ root, report, searching, removing, onSearch, onRemove }: Props) {
  return (
    <div className="dups">
      <section className="summary">
        <div>
          {report ? (
            <>
              <div className="summary-n">{bytes(report.wastedBytes)}</div>
              <div className="muted">{t().dupSummary(report.groups.length, num(report.filesSeen))}</div>
            </>
          ) : (
            <p className="muted">{t().dupIntro}</p>
          )}
        </div>
        <button className={report ? "secondary" : "primary big"} disabled={searching != null} onClick={onSearch}>
          {searching != null ? t().dupSearching(num(searching)) : report ? t().dupSearchAgain : t().dupSearch}
        </button>
      </section>

      {report && !report.groups.length && <p className="muted empty-state">{t().dupNone}</p>}

      {report?.groups.map((g) => {
        const left = g.copies.filter((c) => !removing.has(c.path));
        return (
          <article key={g.keep.path} className="dup-group">
            <header>
              <strong className="ellipsis" title={g.keep.path}>
                <button type="button" className="reveal" title={t().openFile} onClick={() => openFile(g.keep.path)}>{fileName(g.keep.path)}</button>
              </strong>
              <span className="muted small">{t().dupEach(bytes(g.sizeBytes), g.copies.length + 1)}</span>
              <span className="size">{bytes(g.wastedBytes)}</span>
              {g.copies.length > 1 && (
                <button className="secondary" disabled={!left.length} onClick={() => onRemove(g, g.copies.map((c) => c.path))}>
                  {t().dupRemoveAll(g.copies.length)}
                </button>
              )}
            </header>
            <ul>
              <li className="keep">
                <span className="tag">{t().dupKeep}</span>
                <Reveal path={g.keep.path} className="ellipsis mono">{folder(g.keep.path, root)}</Reveal>
                <span className="muted small">{date(g.keep.mtime)}</span>
                <span />
              </li>
              {g.copies.map((c) => (
                <li key={c.path}>
                  <span className="tag copy">{t().dupCopy}</span>
                  <Reveal path={c.path} className="ellipsis mono">{folder(c.path, root)}</Reveal>
                  <span className="muted small">{date(c.mtime)}</span>
                  <button className="link" disabled={removing.has(c.path)} onClick={() => onRemove(g, [c.path])}>
                    {removing.has(c.path) ? "…" : t().dupTrash}
                  </button>
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </div>
  );
}
