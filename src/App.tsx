import { useEffect, useMemo, useState } from "react";
import {
  cleanCaches, defaultRoot, inTauri, pickFolder, reveal, scan, sleepProject, wakeProject,
  type Overview, type Project, type SleepRecord,
} from "./api";
import { ago, bytes, date, daysAgo } from "./format";
import "./App.css";

const thresholds = [
  { days: 30, label: "1 mois" },
  { days: 90, label: "3 mois" },
  { days: 180, label: "6 mois" },
  { days: 0, label: "Tous" },
];

type Busy = { root: string; action: "sleep" | "wake" } | null;

export default function App() {
  const [root, setRoot] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [scanning, setScanning] = useState<number | null>(null);
  const [threshold, setThreshold] = useState(90);
  const [permanent, setPermanent] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [log, setLog] = useState<{ root: string; name: string; lines: string[]; error?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    defaultRoot().then(setRoot);
  }, []);

  const dozing = useMemo(
    () => (data?.awake ?? []).filter((p) => (daysAgo(p.lastActivity) ?? 0) >= threshold),
    [data, threshold],
  );
  const active = (data?.awake ?? []).filter((p) => !dozing.includes(p));
  const dozingBytes = dozing.reduce((s, p) => s + p.totalBytes, 0);
  const freedBytes = (data?.sleeping ?? []).reduce((s, r) => s + r.freedBytes, 0);
  const biggest = Math.max(1, ...(data?.awake ?? []).map((p) => p.totalBytes));

  async function runScan() {
    setScanning(0);
    setError(null);
    try {
      setData(await scan(root, setScanning));
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(null);
    }
  }

  async function doSleep(p: Project) {
    setBusy({ root: p.root, action: "sleep" });
    setError(null);
    try {
      const rec = await sleepProject(p, permanent);
      setData((d) => d && {
        ...d,
        awake: d.awake.filter((x) => x.root !== p.root),
        sleeping: [rec, ...d.sleeping.filter((r) => r.project !== rec.project)],
      });
    } catch (e) {
      setError(`${p.name} : ${e}`);
    } finally {
      setBusy(null);
    }
  }

  async function sleepAll() {
    for (const p of dozing) await doSleep(p);
  }

  async function doWake(r: SleepRecord) {
    setBusy({ root: r.project, action: "wake" });
    setLog({ root: r.project, name: r.name, lines: [] });
    try {
      await wakeProject(r.project, (line) => setLog((l) => l && { ...l, lines: [...l.lines, line] }));
      setData((d) => d && { ...d, sleeping: d.sleeping.filter((x) => x.project !== r.project) });
    } catch (e) {
      setLog((l) => l && { ...l, error: String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function clearCache(path: string) {
    const [out] = await cleanCaches([path], permanent);
    if (out.ok) setData((d) => d && { ...d, caches: d.caches.filter((c) => c.path !== path) });
    else setError(`${path} : ${out.error}`);
  }

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <Marmot />
          <div>
            <h1>Marmotte</h1>
            <p>Endors les projets qui dorment déjà. Réveille-les quand tu en as besoin.</p>
          </div>
        </div>
        <div className="folder">
          <code title={root}>{root || "…"}</code>
          {inTauri && <button className="link" onClick={async () => { const p = await pickFolder(); if (p) setRoot(p); }}>Changer</button>}
          <button className="primary" onClick={runScan} disabled={scanning != null || !root}>
            {scanning != null ? `${scanning.toLocaleString("fr-FR")} dossiers…` : data ? "Relancer" : "Chercher mes projets"}
          </button>
        </div>
      </header>

      {error && <pre className="error" onClick={() => setError(null)}>{error}</pre>}

      {!data ? (
        <div className="welcome">
          <Marmot big />
          <p>Marmotte cherche tes projets, regarde depuis quand tu n'y as pas touché, et te propose d'endormir ceux qui dorment : leurs <code>node_modules</code>, <code>target</code> et <code>.venv</code> partent à la corbeille, et Marmotte note la commande pour les réveiller.</p>
          {!inTauri && <p className="muted">Mode démo dans le navigateur : les données sont inventées.</p>}
        </div>
      ) : (
        <>
          <section className="hero">
            <div>
              <div className="hero-n">{bytes(dozingBytes)}</div>
              <div className="muted">dans {dozing.length} projet{dozing.length > 1 ? "s" : ""} sans activité depuis</div>
              <div className="seg">
                {thresholds.map((t) => (
                  <button key={t.days} className={threshold === t.days ? "on" : ""} onClick={() => setThreshold(t.days)}>{t.label}</button>
                ))}
              </div>
            </div>
            <div className="hero-side">
              <button className="sleep big" disabled={!dozing.length || busy != null} onClick={sleepAll}>
                Endormir les {dozing.length}
              </button>
              {freedBytes > 0 && <div className="muted small">Déjà {bytes(freedBytes)} rendus par les projets endormis</div>}
            </div>
          </section>

          <h2>À endormir <span className="muted">· {dozing.length}</span></h2>
          {dozing.length ? dozing.map((p) => (
            <ProjectRow key={p.root} p={p} root={data.root} biggest={biggest} busy={busy} onSleep={doSleep} />
          )) : <p className="muted empty">Aucun projet inactif depuis aussi longtemps.</p>}

          {log && !data.sleeping.some((r) => r.project === log.root) && (
            <div className="row awoke">
              <div className="sun" />
              <div className="info">
                <div className="name">{log.name} est réveillé</div>
                <pre className="log">{log.lines.join("\n")}</pre>
              </div>
              <button className="ghost" onClick={() => setLog(null)}>OK</button>
            </div>
          )}

          {data.sleeping.length > 0 && (
            <>
              <h2>Endormis <span className="muted">· {data.sleeping.length}</span></h2>
              {data.sleeping.map((r) => (
                <div key={r.project} className="row asleep">
                  <div className="zz">z<sup>z</sup></div>
                  <div className="info">
                    <div className="name">{r.name}</div>
                    <div className="muted small">Endormi le {date(r.sleptAt)} · {bytes(r.freedBytes)} rendus</div>
                    <div className="cmds">
                      {r.wake.length ? r.wake.map((c) => <code key={c.cwd + c.run}>{c.run}</code>) : <span className="muted small">Se reconstruit au prochain build</span>}
                    </div>
                    {log?.root === r.project && (
                      <pre className={`log ${log.error ? "failed" : ""}`}>{[...log.lines, log.error].filter(Boolean).join("\n")}</pre>
                    )}
                  </div>
                  <button className="wake" disabled={busy != null} onClick={() => doWake(r)}>
                    {busy?.root === r.project ? "Réveil…" : "Réveiller"}
                  </button>
                </div>
              ))}
            </>
          )}

          {active.length > 0 && (
            <details>
              <summary><h2>Actifs <span className="muted">· {active.length} · {bytes(active.reduce((s, p) => s + p.totalBytes, 0))}</span></h2></summary>
              {active.map((p) => (
                <ProjectRow key={p.root} p={p} root={data.root} biggest={biggest} busy={busy} onSleep={doSleep} />
              ))}
            </details>
          )}

          {data.caches.length > 0 && (
            <details>
              <summary><h2>Caches partagés <span className="muted">· {bytes(data.caches.reduce((s, c) => s + c.sizeBytes, 0))}</span></h2></summary>
              <p className="muted small">Pas liés à un projet : ils se re-remplissent à la prochaine installation.</p>
              {data.caches.map((c) => (
                <div key={c.path} className="row cache">
                  <div className="info">
                    <div className="name">{c.ruleName}</div>
                    <div className="muted small path">{c.path}</div>
                  </div>
                  <div className="size">{bytes(c.sizeBytes)}</div>
                  <button className="ghost" onClick={() => clearCache(c.path)}>Vider</button>
                </div>
              ))}
            </details>
          )}

          <footer className="muted small">
            <label><input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} /> Supprimer définitivement au lieu de mettre à la corbeille</label>
            <span>{data.dirsVisited.toLocaleString("fr-FR")} dossiers parcourus</span>
          </footer>
        </>
      )}
    </div>
  );
}

function ProjectRow({ p, root, biggest, busy, onSleep }: {
  p: Project; root: string; biggest: number; busy: Busy; onSleep: (p: Project) => void;
}) {
  const rel = p.root.startsWith(root) ? p.root.slice(root.length).replace(/^\//, "") : p.root;
  const days = daysAgo(p.lastActivity) ?? 0;
  return (
    <div className="row">
      <div className="age" title={p.isGit ? "Dernier commit ou checkout" : "Date du dossier"}>
        <span className={`moon m${Math.min(4, Math.floor(days / 60))}`} />
        <span className="small">{ago(p.lastActivity)}</span>
      </div>
      <div className="info">
        <div className="name" onDoubleClick={() => reveal(p.root)}>{p.name}{rel !== p.name && <span className="muted small"> {rel}</span>}</div>
        <div className="chips">
          {p.findings.map((f) => <span key={f.path} className="chip" title={f.path}>{f.ruleName} · {bytes(f.sizeBytes)}</span>)}
        </div>
        <div className="muted small">
          Pour le réveiller : {p.wake.length ? p.wake.map((c) => <code key={c.cwd + c.run}>{c.run}</code>) : "rien, ça se reconstruit au prochain build"}
        </div>
      </div>
      <div className="size">
        {bytes(p.totalBytes)}
        <div className="bar"><div style={{ width: `${(p.totalBytes / biggest) * 100}%` }} /></div>
      </div>
      <button className="sleep" disabled={busy != null} onClick={() => onSleep(p)}>
        {busy?.root === p.root ? "…" : "Endormir"}
      </button>
    </div>
  );
}

/** The mascot, drawn in code: a round marmot, eyes closed. */
function Marmot({ big = false }: { big?: boolean }) {
  const s = big ? 120 : 44;
  return (
    <svg width={s} height={s} viewBox="0 0 64 64" aria-hidden>
      <ellipse cx="32" cy="38" rx="22" ry="20" fill="#a8774f" />
      <circle cx="14" cy="20" r="6" fill="#a8774f" /><circle cx="50" cy="20" r="6" fill="#a8774f" />
      <circle cx="14" cy="20" r="3" fill="#7a5233" /><circle cx="50" cy="20" r="3" fill="#7a5233" />
      <ellipse cx="32" cy="30" rx="20" ry="17" fill="#c08f63" />
      <ellipse cx="32" cy="40" rx="10" ry="7" fill="#ead2b4" />
      <path d="M21 29q4 3 8 0M35 29q4 3 8 0" stroke="#3b2a1e" strokeWidth="2" fill="none" strokeLinecap="round" />
      <ellipse cx="32" cy="36" rx="3" ry="2" fill="#3b2a1e" />
      <rect x="29" y="40" width="6" height="4" rx="1" fill="#fff" />
    </svg>
  );
}
