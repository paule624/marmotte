import { useEffect, useMemo, useState } from "react";
import {
  cleanCaches, defaultRoot, emptyDocker, removeToolchain, inTauri, pickFolder, reveal, scan, sleepProject, wakeProject,
  type Overview, type Project, type SleepRecord,
} from "./api";
import { Burrow } from "./Burrow";
import { bytes, daysAgo, msg, num } from "./format";
import { t } from "./i18n";
import { Marmot } from "./Marmot";
import { Pantry } from "./Pantry";
import { ProjectCard } from "./ProjectCard";
import "./App.css";

const thresholds = [30, 90, 180];
type Tab = "awake" | "asleep" | "pantry";
type Log = { root: string; name: string; lines: string[]; error?: string; done?: boolean };

export default function App() {
  const [root, setRoot] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [scanning, setScanning] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("awake");
  const [threshold, setThreshold] = useState(90);
  const [sortBy, setSortBy] = useState<"size" | "age">("size");
  const [permanent, setPermanent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<Log | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    defaultRoot().then(setRoot);
  }, []);

  const isReady = (p: Project) => (daysAgo(p.lastActivity) ?? 0) >= threshold;
  const projects = useMemo(
    () =>
      [...(data?.awake ?? [])].sort((a, b) =>
        sortBy === "size" ? b.totalBytes - a.totalBytes : (a.lastActivity ?? 0) - (b.lastActivity ?? 0),
      ),
    [data, sortBy],
  );
  const ready = projects.filter(isReady);
  const readyBytes = ready.reduce((s, p) => s + p.totalBytes, 0);
  const sleeping = data?.sleeping ?? [];
  const freedBytes = sleeping.reduce((s, r) => s + r.freedBytes, 0);
  const pantryBytes =
    (data?.caches ?? []).reduce((s, c) => s + c.sizeBytes, 0) +
    (data?.dockerPantry ?? []).reduce((s, d) => s + d.reclaimableBytes, 0) +
    (data?.toolchains ?? []).reduce((s, x) => s + x.sizeBytes, 0);

  async function runScan() {
    setScanning(0);
    setError(null);
    try {
      setData(await scan(root, setScanning));
    } catch (e) {
      setError(msg(e));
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
      setError(`${p.name}: ${msg(e)}`);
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
      setLog((l) => l && { ...l, error: msg(e) });
    } finally {
      setBusy(null);
    }
  }

  async function clearCache(path: string) {
    const [out] = await cleanCaches([path], permanent);
    if (out.ok) setData((d) => d && { ...d, caches: d.caches.filter((c) => c.path !== path) });
    else setError(`${path}: ${out.error}`);
  }

  async function clearDocker(id: string) {
    try {
      await emptyDocker(id);
      setData((d) => d && { ...d, dockerPantry: d.dockerPantry.filter((x) => x.id !== id) });
    } catch (e) {
      setError(msg(e));
    }
  }

  async function clearToolchain(id: string) {
    try {
      await removeToolchain(id, permanent);
      setData((d) => d && { ...d, toolchains: d.toolchains.filter((x) => x.id !== id) });
    } catch (e) {
      setError(msg(e));
    }
  }

  const tabs: { id: Tab; label: string; badge: string }[] = [
    { id: "awake", label: t().tabAwake, badge: `${projects.length}` },
    { id: "asleep", label: t().tabAsleep, badge: sleeping.length ? `${sleeping.length} · ${bytes(freedBytes)}` : "0" },
    { id: "pantry", label: t().tabPantry, badge: bytes(pantryBytes) },
  ];

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <Marmot mood="awake" size={34} />
          <h1>Marmotte</h1>
        </div>
        {data && (
          <nav className="tabs">
            {tabs.map((x) => (
              <button key={x.id} className={tab === x.id ? "on" : ""} onClick={() => setTab(x.id)}>
                {x.label} <span className="badge">{x.badge}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="folder">
          <code title={root}>{root || "…"}</code>
          {inTauri && <button className="link" onClick={async () => { const p = await pickFolder(); if (p) setRoot(p); }}>{t().change}</button>}
          <button className="primary" onClick={runScan} disabled={scanning != null || !root}>
            {scanning != null ? t().folders(num(scanning)) : data ? t().rescan : t().find}
          </button>
        </div>
      </header>

      <main>
        {error && <pre className="error" onClick={() => setError(null)}>{error}</pre>}

        {log && (
          <div className={`log-panel ${log.error ? "failed" : ""}`}>
            <div className="log-head">
              <strong>{log.error ? t().didntWake(log.name) : log.done ? t().isAwake(log.name) : t().wakingName(log.name)}</strong>
              {(log.done || log.error) && <button className="link" onClick={() => setLog(null)}>{t().close}</button>}
            </div>
            <pre>{[...log.lines, log.error].filter(Boolean).join("\n")}</pre>
          </div>
        )}

        {!data ? (
          <div className="welcome">
            <Marmot mood="drowsy" size={120} />
            <h2>{t().welcomeTitle}</h2>
            <p>{t().welcomeText}</p>
            {!inTauri && <p className="muted">{t().demo}</p>}
          </div>
        ) : tab === "awake" ? (
          <>
            <section className="summary">
              <div>
                <div className="summary-n">{bytes(readyBytes)}</div>
                <div className="muted">
                  {t().readyIn(ready.length)}
                  <span className="seg">
                    {thresholds.map((d) => (
                      <button key={d} className={threshold === d ? "on" : ""} onClick={() => setThreshold(d)}>{t().months(d / 30)}</button>
                    ))}
                  </span>
                </div>
              </div>
              <button className="primary big" disabled={!ready.length || busy != null} onClick={sleepAll}>
                {t().sleepAll(ready.length)}
              </button>
            </section>
            <div className="sortbar small muted">
              {t().sortBy}
              <span className="seg">
                <button className={sortBy === "size" ? "on" : ""} onClick={() => setSortBy("size")}>{t().bySize}</button>
                <button className={sortBy === "age" ? "on" : ""} onClick={() => setSortBy("age")}>{t().byAge}</button>
              </span>
            </div>
            <section className="grid">
              {projects.length ? projects.map((p) => (
                <ProjectCard key={p.root} p={p} root={data.root} ready={isReady(p)} busy={busy === p.root}
                  disabled={busy != null} onSleep={doSleep} onReveal={reveal} />
              )) : <p className="muted">{t().allAsleep}</p>}
            </section>
          </>
        ) : tab === "asleep" ? (
          <Burrow sleeping={[...sleeping].sort((a, b) => b.freedBytes - a.freedBytes)} waking={busy} disabled={busy != null} onWake={doWake} />
        ) : (
          <Pantry caches={data.caches} docker={data.dockerPantry} toolchains={data.toolchains} onEmpty={clearCache} onEmptyDocker={clearDocker} onRemoveToolchain={clearToolchain} />
        )}
      </main>

      {data && (
        <footer className="bottom small muted">
          <label><input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} /> {t().permanent}</label>
          <span>{t().scanned(num(data.dirsVisited))}</span>
        </footer>
      )}
    </div>
  );
}
