import { useEffect, useMemo, useState } from "react";
import { cleanPaths, defaultRoot, inTauri, pickFolder, reveal, scan, type Finding, type ScanReport } from "./api";
import { ago, bytes, color, daysAgo, shortPath } from "./format";
import { Treemap, type GroupBy } from "./Treemap";
import "./App.css";

type Status = { kind: "idle" } | { kind: "scanning"; dirs: number } | { kind: "error"; message: string };

export default function App() {
  const [root, setRoot] = useState("");
  const [includeCaches, setIncludeCaches] = useState(true);
  const [groupBy, setGroupBy] = useState<GroupBy>("ecosystem");
  const [staleOnly, setStaleOnly] = useState(false);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<string | null>(null);
  const [permanent, setPermanent] = useState(false);
  const [freed, setFreed] = useState<number | null>(null);

  useEffect(() => {
    defaultRoot().then(setRoot);
  }, []);

  const findings = useMemo(() => {
    const all = report?.findings ?? [];
    return staleOnly ? all.filter((f) => (daysAgo(f.lastModified) ?? 0) >= 30) : all;
  }, [report, staleOnly]);

  const byPath = useMemo(() => new Map(findings.map((f) => [f.path, f])), [findings]);
  const selection = [...selected].map((p) => byPath.get(p)).filter((f): f is Finding => !!f);
  const selectedBytes = selection.reduce((s, f) => s + f.sizeBytes, 0);
  const focus = focused ? byPath.get(focused) : undefined;

  async function runScan() {
    if (!root) return;
    setStatus({ kind: "scanning", dirs: 0 });
    setFreed(null);
    setFocused(null);
    try {
      const r = await scan(root, includeCaches, (dirs) => setStatus({ kind: "scanning", dirs }));
      setReport(r);
      // Pre-select what is safe and untouched for 30 days.
      setSelected(
        new Set(r.findings.filter((f) => f.safety === "safe" && (daysAgo(f.lastModified) ?? 0) >= 30).map((f) => f.path)),
      );
      setStatus({ kind: "idle" });
    } catch (e) {
      setStatus({ kind: "error", message: String(e) });
    }
  }

  async function choose() {
    const picked = await pickFolder();
    if (picked) setRoot(picked);
  }

  function toggle(path: string) {
    setSelected((s) => {
      const n = new Set(s);
      n.has(path) ? n.delete(path) : n.add(path);
      return n;
    });
  }

  async function cleanSelection() {
    const out = await cleanPaths(selection.map((f) => f.path), permanent);
    const done = new Set(out.filter((o) => o.ok).map((o) => o.path));
    const failed = out.filter((o) => !o.ok);
    setFreed(selection.filter((f) => done.has(f.path)).reduce((s, f) => s + f.sizeBytes, 0));
    setReport((r) =>
      r && {
        ...r,
        findings: r.findings.filter((f) => !done.has(f.path)),
        totalBytes: r.totalBytes - selection.filter((f) => done.has(f.path)).reduce((s, f) => s + f.sizeBytes, 0),
      },
    );
    setSelected(new Set());
    if (failed.length) setStatus({ kind: "error", message: failed.map((f) => `${f.path} : ${f.error}`).join("\n") });
  }

  const scanning = status.kind === "scanning";

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo">◐</span> Exuvia
        </div>
        <p className="tagline">Ce que tes outils de dev laissent derrière eux.</p>

        <section>
          <h3>Dossier</h3>
          <div className="root" title={root}>{root || "…"}</div>
          <button className="ghost" onClick={choose} disabled={!inTauri}>Choisir…</button>
          <label className="check">
            <input type="checkbox" checked={includeCaches} onChange={(e) => setIncludeCaches(e.target.checked)} />
            Inclure les caches globaux
          </label>
          <button className="primary" onClick={runScan} disabled={scanning || !root}>
            {scanning ? `Analyse… ${status.dirs.toLocaleString("fr-FR")} dossiers` : "Analyser"}
          </button>
        </section>

        <section>
          <h3>Regrouper par</h3>
          <div className="seg">
            <button className={groupBy === "ecosystem" ? "on" : ""} onClick={() => setGroupBy("ecosystem")}>Écosystème</button>
            <button className={groupBy === "project" ? "on" : ""} onClick={() => setGroupBy("project")}>Projet</button>
          </div>
          <label className="check">
            <input type="checkbox" checked={staleOnly} onChange={(e) => setStaleOnly(e.target.checked)} />
            Projets inactifs depuis 30 j
          </label>
        </section>

        {report && (
          <section className="legend">
            <h3>Écosystèmes</h3>
            {[...new Set(findings.map((f) => f.ecosystem))].map((e) => (
              <div key={e}>
                <span className="dot" style={{ background: color(e) }} /> {e}
              </div>
            ))}
          </section>
        )}

        <footer className="muted">
          {report
            ? `${report.dirsVisited.toLocaleString("fr-FR")} dossiers parcourus`
            : "Rien n'est supprimé sans ton accord."}
          {!inTauri && <div className="demo">Mode démo (navigateur)</div>}
        </footer>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <div className="crumb">{report ? shortPath(report.root, "") : "Aucune analyse"}</div>
            {report && (
              <div className="muted small">
                {bytes(report.totalBytes)} récupérables · {report.findings.length} dépouilles
              </div>
            )}
          </div>
          {freed != null && <div className="freed">{bytes(freed)} libérés 🎉</div>}
        </header>
        {status.kind === "error" && <pre className="error">{status.message}</pre>}
        {report && findings.length > 0 ? (
          <Treemap
            findings={findings}
            root={report.root}
            groupBy={groupBy}
            selected={selected}
            focused={focused}
            onToggle={toggle}
            onFocus={setFocused}
          />
        ) : (
          <div className="empty">
            {scanning ? "Analyse en cours…" : report ? "Rien à nettoyer ici. Bravo." : "Choisis un dossier puis lance l'analyse."}
          </div>
        )}
        <div className="hint muted small">Clic : détails · Double-clic ou ⌘-clic : sélectionner</div>
      </main>

      <aside className="panel">
        {focus ? (
          <section>
            <h3>Détail</h3>
            <div className="detail-title">
              <span className="dot" style={{ background: color(focus.ecosystem) }} /> {focus.ruleName}
            </div>
            <dl>
              <dt>Taille</dt><dd>{bytes(focus.sizeBytes)}</dd>
              <dt>Projet</dt><dd className="path">{shortPath(focus.project, report?.root ?? "")}</dd>
              <dt>Dernière activité</dt><dd>{ago(focus.lastModified)}</dd>
              <dt>Sûreté</dt><dd>{focus.safety === "safe" ? "Régénérable" : "⚠️ À vérifier"}</dd>
              {focus.regenerate && (<><dt>Pour le retrouver</dt><dd><code>{focus.regenerate}</code></dd></>)}
            </dl>
            <div className="row">
              <button className="ghost" onClick={() => toggle(focus.path)}>
                {selected.has(focus.path) ? "Retirer de la sélection" : "Sélectionner"}
              </button>
              <button className="ghost" onClick={() => reveal(focus.path)} disabled={!inTauri}>Afficher</button>
            </div>
          </section>
        ) : (
          <section className="muted small">Clique sur une case pour voir ce que c'est.</section>
        )}

        <section className="selection">
          <h3>Sélection</h3>
          <div className="big">{bytes(selectedBytes)}</div>
          <div className="muted small">{selection.length} dossiers</div>
          <ul>
            {selection.slice(0, 8).map((f) => (
              <li key={f.path} onClick={() => setFocused(f.path)}>
                <span className="dot" style={{ background: color(f.ecosystem) }} />
                <span className="ellipsis">{shortPath(f.path, report?.root ?? "")}</span>
                <span className="muted">{bytes(f.sizeBytes)}</span>
              </li>
            ))}
            {selection.length > 8 && <li className="muted">+ {selection.length - 8} autres</li>}
          </ul>
          <label className="check">
            <input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} />
            Supprimer définitivement (sinon : corbeille)
          </label>
          <button className="danger" disabled={!selection.length} onClick={cleanSelection}>
            {permanent ? "Supprimer" : "Envoyer à la corbeille"}
          </button>
        </section>
      </aside>
    </div>
  );
}
