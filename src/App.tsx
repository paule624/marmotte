import { useEffect, useMemo, useState } from "react";
import {
  cleanCaches, defaultRoot, inTauri, pickFolder, reveal, scan, sleepProject, wakeProject,
  type Overview, type Project, type SleepRecord,
} from "./api";
import { Burrow } from "./Burrow";
import { bytes, daysAgo } from "./format";
import { Marmot } from "./Marmot";
import { ProjectCard } from "./ProjectCard";
import "./App.css";

const thresholds = [
  { days: 30, label: "1 month" },
  { days: 90, label: "3 months" },
  { days: 180, label: "6 months" },
];

type Log = { root: string; name: string; lines: string[]; error?: string; done?: boolean };

export default function App() {
  const [root, setRoot] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [scanning, setScanning] = useState<number | null>(null);
  const [threshold, setThreshold] = useState(90);
  const [permanent, setPermanent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<Log | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    defaultRoot().then(setRoot);
  }, []);

  const isReady = (p: Project) => (daysAgo(p.lastActivity) ?? 0) >= threshold;
  const projects = useMemo(() => {
    const awake = data?.awake ?? [];
    // Projects ready for bed first, heaviest first; then the active ones.
    return [...awake].sort((a, b) => Number(isReady(b)) - Number(isReady(a)) || b.totalBytes - a.totalBytes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, threshold]);
  const ready = projects.filter(isReady);
  const readyBytes = ready.reduce((s, p) => s + p.totalBytes, 0);
  const cacheBytes = (data?.caches ?? []).reduce((s, c) => s + c.sizeBytes, 0);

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
    setBusy(p.root);
    setError(null);
    try {
      const rec = await sleepProject(p, permanent);
      setData((d) => d && {
        ...d,
        awake: d.awake.filter((x) => x.root !== p.root),
        sleeping: [rec, ...d.sleeping.filter((r) => r.project !== rec.project)],
      });
    } catch (e) {
      setError(`${p.name}: ${e}`);
    } finally {
      setBusy(null);
    }
  }

  async function sleepAll() {
    for (const p of ready) await doSleep(p);
  }

  async function doWake(r: SleepRecord) {
    setBusy(r.project);
    setLog({ root: r.project, name: r.name, lines: [] });
    try {
      await wakeProject(r.project, (line) => setLog((l) => l && { ...l, lines: [...l.lines, line] }));
      setLog((l) => l && { ...l, done: true });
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
    else setError(`${path}: ${out.error}`);
  }

  return (
    <div className="world">
      <div className="sky">
        <header className="top">
          <div className="brand">
            <Marmot mood="awake" size={40} />
            <h1>Marmotte</h1>
          </div>
          <div className="folder">
            <code title={root}>{root || "…"}</code>
            {inTauri && <button className="link" onClick={async () => { const p = await pickFolder(); if (p) setRoot(p); }}>Change</button>}
            <button className="primary" onClick={runScan} disabled={scanning != null || !root}>
              {scanning != null ? `${scanning.toLocaleString("en-US")} folders…` : data ? "Rescan" : "Find my projects"}
            </button>
          </div>
        </header>

        {error && <pre className="error" onClick={() => setError(null)}>{error}</pre>}

        {!data ? (
          <div className="welcome">
            <Marmot mood="drowsy" size={140} />
            <h2>Your old projects are hibernating anyway.</h2>
            <p>Marmotte finds the projects you haven't touched in months and puts them to sleep: their <code>node_modules</code>, <code>target</code> and <code>.venv</code> go to the Trash, and Marmotte remembers how to bring them back. One click wakes them up again.</p>
            {!inTauri && <p className="muted">Demo mode in the browser: the data is made up.</p>}
          </div>
        ) : (
          <>
            <section className="summary">
              <div>
                <div className="summary-n">{bytes(readyBytes)}</div>
                <div>
                  in {ready.length} project{ready.length === 1 ? "" : "s"} with no commit for
                  <span className="seg">
                    {thresholds.map((t) => (
                      <button key={t.days} className={threshold === t.days ? "on" : ""} onClick={() => setThreshold(t.days)}>{t.label}</button>
                    ))}
                  </span>
                </div>
              </div>
              <button className="sleep big" disabled={!ready.length || busy != null} onClick={sleepAll}>
                Put {ready.length === 1 ? "it" : `all ${ready.length}`} to sleep
              </button>
            </section>

            <section className="meadow">
              {projects.length ? projects.map((p) => (
                <ProjectCard key={p.root} p={p} root={data.root} ready={isReady(p)} busy={busy === p.root}
                  disabled={busy != null} onSleep={doSleep} onReveal={reveal} />
              )) : <p className="muted">Every project is asleep. The meadow is quiet.</p>}
            </section>
          </>
        )}
      </div>

      {data && (
        <>
          <div className="grass" />
          <div className="earth">
            {log && (
              <div className={`log-panel ${log.error ? "failed" : ""}`}>
                <div className="log-head">
                  <strong>{log.error ? `${log.name} didn't wake up` : log.done ? `${log.name} is awake ☀️` : `Waking ${log.name}…`}</strong>
                  {(log.done || log.error) && <button className="link light" onClick={() => setLog(null)}>Close</button>}
                </div>
                <pre>{[...log.lines, log.error].filter(Boolean).join("\n")}</pre>
              </div>
            )}

            <Burrow sleeping={data.sleeping} waking={busy} disabled={busy != null} onWake={doWake} />

            {data.caches.length > 0 && (
              <details className="pantry">
                <summary>Pantry: shared caches · {bytes(cacheBytes)}</summary>
                <p className="small">Not tied to a project. They fill up again on the next install.</p>
                {data.caches.map((c) => (
                  <div key={c.path} className="pantry-row">
                    <span>{c.ruleName}</span>
                    <span className="ellipsis small">{c.path}</span>
                    <strong>{bytes(c.sizeBytes)}</strong>
                    <button className="ghost" onClick={() => clearCache(c.path)}>Empty</button>
                  </div>
                ))}
              </details>
            )}

            <footer className="small">
              <label><input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} /> Delete for good instead of moving to the Trash</label>
              <span>{data.dirsVisited.toLocaleString("en-US")} folders scanned</span>
            </footer>
          </div>
        </>
      )}
    </div>
  );
}
