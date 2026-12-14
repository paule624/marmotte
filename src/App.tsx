import { useEffect, useMemo, useRef, useState } from "react";
import {
  cleanCaches, defaultRoot, emptyDocker, findDuplicates, history, planSleep, removeDuplicate, removeToolchain, inTauri, purgeTrash, scan, sleepingNow, sleepProject, undoSleep, wakeProject,
  type DuplicateGroup, type DuplicateReport, type HistorySummary, type Overview, type SleepPlan, type Project, type SleepRecord,
} from "./api";
import { autoSleepStep, loadPending, savePending, type AutoSleep, type Pending } from "./autosleep";
import { Burrow } from "./Burrow";
import { Duplicates } from "./Duplicates";
import { Folders } from "./Folders";
import { History } from "./History";
import { SleepConfirm } from "./SleepConfirm";
import { WakeConfirm } from "./WakeConfirm";
import { ago, bytes, daysAgo, msg, num } from "./format";
import { lang, t } from "./i18n";
import { Marmot } from "./Marmot";
import { Pantry } from "./Pantry";
import { Ai } from "./Ai";
import { Settings } from "./Settings";
import { checkUpdate, launchAtLogin, newlyReady, notify, onTrayAction, setLaunchAtLogin, setTrayMenu, type TrayEntry, type Update } from "./desktop";
import { loadPrefs, matches, savePrefs } from "./prefs";
import { ProjectCard } from "./ProjectCard";
import "./App.css";

const thresholds = [30, 90, 180];
/** While the app sits in the menu bar, it looks again this often. */
const RESCAN_EVERY_MS = 6 * 60 * 60 * 1000;
type Tab = "awake" | "asleep" | "ai" | "pantry" | "dups" | "history";
type Log = { root: string; name: string; lines: string[]; error?: string; done?: boolean; record?: SleepRecord };

/** A just-woken project, enough to put it back to sleep: the engine scans its folder again anyway. */
const asProject = (r: SleepRecord): Project => ({
  root: r.project, name: r.name, isGit: false, worktreeOf: null, lastActivity: null,
  ecosystems: r.ecosystems, findings: [], docker: null, totalBytes: r.freedBytes, wake: r.wake,
});

export default function App() {
  const [prefs] = useState(loadPrefs);
  const [roots, setRoots] = useState<string[]>(prefs.roots);
  const [ignore, setIgnore] = useState<string[]>(prefs.ignore);
  const [data, setData] = useState<Overview | null>(null);
  const [scanning, setScanning] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("awake");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [threshold, setThreshold] = useState(prefs.threshold);
  const [sortBy, setSortBy] = useState<"size" | "age">(prefs.sortBy);
  const [permanent, setPermanent] = useState(prefs.permanent);
  const [keepAwake, setKeepAwake] = useState<Set<string>>(new Set(prefs.keepAwake));
  const [query, setQuery] = useState("");
  /** When the last scan finished, for the menu bar. */
  const [scannedAt, setScannedAt] = useState<number | null>(null);
  const [hist, setHist] = useState<HistorySummary | null>(null);
  const refreshHistory = () => history().then(setHist).catch(() => {});
  const [autoSleep, setAutoSleep] = useState<AutoSleep>(prefs.autoSleep);
  const [trashDays, setTrashDays] = useState(prefs.trashDays);
  /** Projects announced for automatic sleep, and when. */
  const [pending, setPending] = useState<Pending>(loadPending);
  /** Launch at login: null where the platform can't do it (or in the browser demo). */
  const [atLogin, setAtLogin] = useState<boolean | null>(null);
  const [update, setUpdate] = useState<Update | null>(null);
  /** Download progress of the update, in percent; null before it starts or when the size is unknown. */
  const [installing, setInstalling] = useState<{ pct: number | null } | null>(null);
  /** The project being put to sleep or woken up right now. */
  const [busy, setBusy] = useState<string | null>(null);
  /** Projects waiting their turn: one sleeps or wakes at a time, the others wait in line. */
  const [queued, setQueued] = useState<Set<string>>(new Set());
  const queuedRef = useRef(new Set<string>());
  const line = useRef<Promise<void>>(Promise.resolve());
  const [log, setLog] = useState<Log | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dups, setDups] = useState<DuplicateReport | null>(null);
  const [dupSearch, setDupSearch] = useState<number | null>(null);
  const [removing, setRemoving] = useState<Set<string>>(new Set());
  /** Projects waiting for the user to confirm, with their dry run once done. */
  const [wakeAsk, setWakeAsk] = useState<SleepRecord | null>(null);
  const [confirm, setConfirm] = useState<{ projects: Project[]; plans: SleepPlan[] | null; error: string | null } | null>(null);

  // A folder scanned before is scanned again at launch; the first time, the app waits for a click.
  useEffect(() => {
    if (prefs.scanned && prefs.roots.length) runScan(prefs.roots, prefs.ignore);
    else if (!prefs.roots.length) defaultRoot().then((r) => setRoots([r]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    savePrefs({ roots, ignore, scanned: prefs.scanned || data != null, threshold, sortBy, permanent, keepAwake: [...keepAwake], autoSleep, trashDays });
  }, [roots, ignore, data, prefs.scanned, threshold, sortBy, permanent, keepAwake, autoSleep, trashDays]);

  // The space a sleep frees only comes back once the Trash is emptied: Marmotte empties its own
  // folders after `trashDays`, at launch and every 6 hours. Until then, a sleep can be undone.
  useEffect(() => {
    if (!trashDays || !inTauri) return;
    const run = () =>
      purgeTrash(trashDays)
        .then(async (n) => {
          if (!n) return;
          const sleeping = await sleepingNow();
          setData((d) => d && { ...d, sleeping });
        })
        .catch(() => {});
    run();
    const timer = setInterval(run, 6 * 3600 * 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trashDays]);

  useEffect(() => {
    launchAtLogin().then(setAtLogin);
    // Marmotte lives in the menu bar for days: look for updates again every 6 hours.
    const look = () => checkUpdate().then((u) => u && setUpdate(u));
    look();
    const timer = setInterval(look, 6 * 3600 * 1000);
    return () => clearInterval(timer);
  }, []);

  // The window may stay closed for days: say it once per version, in a notification too.
  useEffect(() => {
    if (!update || localStorage.getItem("marmotte.updateNotified") === update.version) return;
    localStorage.setItem("marmotte.updateNotified", update.version);
    notify(t().updateReady(update.version), t().updateHow);
  }, [update]);

  async function installUpdate() {
    if (!update) return;
    setInstalling({ pct: null });
    try {
      await update.install((pct) => setInstalling({ pct }));
    } catch (e) {
      setInstalling(null);
      setError(msg(e));
    }
  }

  async function toggleLaunchAtLogin(on: boolean) {
    try {
      await setLaunchAtLogin(on);
      setAtLogin(on);
    } catch (e) {
      setError(msg(e));
    }
  }

  /** New folders to watch or to leave alone: remember them and look again. */
  function changeFolders(rs: string[], ig: string[]) {
    setRoots(rs);
    setIgnore(ig);
    setDups(null);
    if (data) runScan(rs, ig);
  }

  function toggleKeepAwake(root: string) {
    setKeepAwake((s) => {
      const n = new Set(s);
      if (n.has(root)) n.delete(root);
      else n.add(root);
      return n;
    });
  }

  const isReady = (p: Project) => !keepAwake.has(p.root) && (daysAgo(p.lastActivity) ?? 0) >= threshold;
  const projects = useMemo(
    () =>
      [...(data?.awake ?? [])].sort((a, b) =>
        sortBy === "size" ? b.totalBytes - a.totalBytes : (a.lastActivity ?? 0) - (b.lastActivity ?? 0),
      ),
    [data, sortBy],
  );
  const ready = projects.filter(isReady);
  // Projects ticked on their card, to put to sleep together (whether idle or not).
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selection = projects.filter((p) => selected.has(p.root) && !queued.has(p.root) && busy !== p.root);
  const toggleSelect = (root: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(root)) next.add(root);
      return next;
    });
  const readyBytes = ready.reduce((s, p) => s + p.totalBytes, 0);
  // The menu bar says what the last scan found.
  // After each scan, announce projects that just became ready (not when the user is looking at the window).
  useEffect(() => {
    if (!data) return;
    const fresh = newlyReady(ready.map((p) => p.root));
    if (fresh.length && !document.hasFocus()) {
      const freshBytes = ready.filter((p) => fresh.includes(p.root)).reduce((s, p) => s + p.totalBytes, 0);
      notify(t().notifyTitle(fresh.length), t().notifyBody(bytes(freshBytes)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Look again every few hours while the app sits in the menu bar, unless something is going on.
  const idle = useRef(true);
  idle.current = scanning == null && busy == null && queued.size === 0 && !confirm;
  useEffect(() => {
    if (!inTauri || !data) return;
    const { roots, ignore } = data;
    const timer = setInterval(() => {
      if (idle.current) runScan(roots, ignore);
    }, RESCAN_EVERY_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.roots.join("\n"), data?.ignore.join("\n")]);

  // Automatic sleep, after each scan: announce newly idle projects, and put to sleep (to the Trash,
  // never for good) those announced a day ago that are still idle and not kept awake.
  useEffect(() => {
    if (!data) return;
    if (!autoSleep.on || !inTauri) {
      if (Object.keys(pending).length) { setPending({}); savePending({}); }
      return;
    }
    const idleFor = (p: Project) => (daysAgo(p.lastActivity) ?? 0) >= autoSleep.days;
    const candidates = data.awake.filter((p) => !keepAwake.has(p.root) && idleFor(p) && !queuedRef.current.has(p.root) && busy !== p.root);
    const step = autoSleepStep(candidates.map((p) => p.root), pending, Math.floor(Date.now() / 1000));
    setPending(step.pending);
    savePending(step.pending);
    const pick = (roots: string[]) => candidates.filter((p) => roots.includes(p.root));
    const size = (ps: Project[]) => bytes(ps.reduce((s, p) => s + p.totalBytes, 0));
    const asleep = pick(step.sleep);
    if (asleep.length) {
      for (const p of asleep) doSleep(p, false, true);
      notify(t().autoSleptTitle(asleep.length), t().autoSleptBody(size(asleep)));
    }
    const announced = pick(step.announce);
    if (announced.length) notify(t().autoSoonTitle(announced.length), t().autoSoonBody(size(announced)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, autoSleep.on, autoSleep.days]);

  const shown = query ? projects.filter((p) => matches(query, [p.name, p.root, ...p.ecosystems])) : projects;
  const sleeping = data?.sleeping ?? [];
  const freedBytes = sleeping.reduce((s, r) => s + r.freedBytes, 0);
  const pantryBytes =
    (data?.caches ?? []).reduce((s, c) => s + c.sizeBytes, 0) +
    (data?.dockerPantry ?? []).reduce((s, d) => s + d.reclaimableBytes, 0) +
    (data?.toolchains ?? []).reduce((s, x) => s + x.sizeBytes, 0);

  // The menu bar menu: what can sleep (biggest first), what sleeps, the queue, quick actions and settings.
  useEffect(() => {
    if (!data) return;
    const top = [...ready].sort((a, b) => b.totalBytes - a.totalBytes).slice(0, 8);
    const asleep = [...sleeping].sort((a, b) => b.sleptAt - a.sleptAt).slice(0, 8);
    const busyName = busy ? (data.awake.find((p) => p.root === busy)?.name ?? sleeping.find((r) => r.project === busy)?.name ?? "") : "";
    const headline = ready.length ? t().trayReady(ready.length, bytes(readyBytes)) : t().trayNothing;
    const entries: TrayEntry[] = [
      ...(update ? [
        { kind: "item" as const, id: "update", text: installing ? t().updating : t().trayUpdate(update.version), enabled: !installing },
        { kind: "separator" as const },
      ] : []),
      { kind: "item", id: "status", text: headline, enabled: false },
      ...(busy ? [{ kind: "item" as const, id: "busy", text: t().trayBusy(busyName, queued.size), enabled: false }] : []),
      { kind: "separator" },
      ...top.map((p) => ({
        kind: "item" as const,
        id: `win:sleep:${p.root}`,
        text: `${p.name} · ${bytes(p.totalBytes)} · ${ago(p.lastActivity)}`,
        enabled: busy !== p.root && !queued.has(p.root),
      })),
      ...(ready.length > 1 ? [{ kind: "item" as const, id: "win:sleepAll", text: t().traySleepAll(ready.length, bytes(readyBytes)) }] : []),
      ...(top.length ? [{ kind: "separator" as const }] : []),
      {
        kind: "submenu",
        text: t().trayAsleep(sleeping.length),
        items: asleep.map((r) => ({ kind: "item" as const, id: `wake:${r.project}`, text: t().trayWake(r.name, bytes(r.freedBytes)), enabled: busy !== r.project && !queued.has(r.project) })),
      },
      { kind: "item", id: "win:tab:pantry", text: t().trayPantry(bytes(pantryBytes)), enabled: pantryBytes > 0 },
      { kind: "item", id: "win:tab:history", text: t().trayReport(bytes(hist?.freedBytes ?? 0)) },
      { kind: "separator" },
      { kind: "item", id: "scan", text: scanning != null ? t().trayScanning : t().trayRescan(scannedAt ? new Date(scannedAt * 1000).toLocaleTimeString(lang === "fr" ? "fr-FR" : "en-US", { hour: "2-digit", minute: "2-digit" }) : ""), enabled: scanning == null },
      { kind: "check", id: "toggle:auto", text: t().trayAuto(t().months(autoSleep.days / 30)), checked: autoSleep.on },
      ...(atLogin != null ? [{ kind: "check" as const, id: "toggle:login", text: t().launchAtLogin, checked: atLogin }] : []),
      { kind: "separator" },
      { kind: "item", id: "open", text: t().trayOpen },
      { kind: "item", id: "quit", text: t().trayQuit, accelerator: "CmdOrCtrl+Q" },
    ];
    setTrayMenu(entries, headline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, ready.length, readyBytes, busy, queued, pantryBytes, hist?.freedBytes, scanning == null, scannedAt, autoSleep, atLogin, update, installing != null]);

  // Clicks in the menu bar menu. A ref keeps the handler current without listening again.
  const trayHandler = useRef<(id: string) => void>(() => {});
  trayHandler.current = (id: string) => {
    if (id === "update") return void installUpdate();
    if (!data) return;
    if (id === "scan") runScan();
    else if (id === "win:sleepAll") { setTab("awake"); askSleep(ready); }
    else if (id.startsWith("win:sleep:")) {
      const p = data.awake.find((x) => x.root === id.slice(10));
      if (p) { setTab("awake"); askSleep([p]); }
    } else if (id.startsWith("wake:")) {
      const r = sleeping.find((x) => x.project === id.slice(5));
      if (r) { setTab("asleep"); setWakeAsk(r); }
    } else if (id === "win:tab:pantry") setTab("pantry");
    else if (id === "win:tab:history") setTab("history");
    else if (id === "toggle:auto") setAutoSleep((a) => ({ ...a, on: !a.on }));
    else if (id === "toggle:login" && atLogin != null) toggleLaunchAtLogin(!atLogin);
  };
  useEffect(() => {
    let stop = () => {};
    onTrayAction((id) => trayHandler.current(id)).then((s) => (stop = s));
    return () => stop();
  }, []);

  async function runScan(rs = roots, ig = ignore) {
    setScanning(0);
    setError(null);
    try {
      setData(await scan(rs, ig, setScanning));
      setScannedAt(Math.floor(Date.now() / 1000));
    } catch (e) {
      setError(msg(e));
    } finally {
      setScanning(null);
      refreshHistory();
    }
  }

  function setQueue(f: (s: Set<string>) => void) {
    f(queuedRef.current);
    setQueued(new Set(queuedRef.current));
  }

  /** Put a job in line. It runs once the jobs before it are done, unless cancelled meanwhile. */
  function enqueue(root: string, job: () => Promise<void>) {
    if (queuedRef.current.has(root) || busy === root) return;
    setQueue((s) => s.add(root));
    line.current = line.current.then(async () => {
      if (!queuedRef.current.has(root)) return; // cancelled
      setQueue((s) => s.delete(root));
      setBusy(root);
      try {
        await job();
      } finally {
        setBusy(null);
        refreshHistory();
      }
    });
  }

  const cancel = (root: string) => setQueue((s) => s.delete(root));

  function doSleep(p: Project, perm = permanent, auto = false) {
    enqueue(p.root, async () => {
      try {
        const rec = await sleepProject(p, perm, auto);
        setData((d) => d && {
          ...d,
          awake: d.awake.filter((x) => x.root !== p.root),
          sleeping: [rec, ...d.sleeping.filter((r) => r.project !== rec.project)],
        });
      } catch (e) {
        setError(`${p.name}: ${msg(e)}`);
      }
    });
  }

  /** Show what would go (dry run), and sleep only once the user confirms. */
  async function askSleep(projects: Project[]) {
    const todo = projects.filter((p) => !queuedRef.current.has(p.root) && busy !== p.root);
    if (!todo.length) return;
    setConfirm({ projects: todo, plans: null, error: null });
    try {
      const plans: SleepPlan[] = [];
      for (const p of todo) plans.push(await planSleep(p));
      setConfirm((c) => c && { ...c, plans });
    } catch (e) {
      setConfirm((c) => c && { ...c, error: msg(e) });
    }
  }

  function confirmSleep() {
    if (!confirm) return;
    for (const p of confirm.projects) doSleep(p);
    setConfirm(null);
    setSelected(new Set());
  }

  function sleepAll() {
    askSleep(ready);
  }

  function doWake(r: SleepRecord) {
    enqueue(r.project, async () => {
      setLog({ root: r.project, name: r.name, lines: [], record: r });
      try {
        await wakeProject(r.project, (line) => setLog((l) => l && { ...l, lines: [...l.lines, line] }));
        setLog((l) => l && { ...l, done: true });
        setData((d) => d && { ...d, sleeping: d.sleeping.filter((x) => x.project !== r.project) });
      } catch (e) {
        setLog((l) => l && { ...l, error: msg(e) });
      }
    });
  }

  /** Put the folders back from the Trash: instant, nothing to reinstall. */
  function doUndo(r: SleepRecord) {
    enqueue(r.project, async () => {
      try {
        await undoSleep(r.project);
        setData((d) => d && { ...d, sleeping: d.sleeping.filter((x) => x.project !== r.project) });
        setLog({ root: r.project, name: r.name, lines: [t().undone], done: true, record: r });
        runScan();
      } catch (e) {
        setError(`${r.name}: ${msg(e)}`);
        runScan();
      }
    });
  }

  async function clearCache(path: string) {
    const [out] = await cleanCaches([path], permanent);
    if (out.ok) setData((d) => d && { ...d, caches: d.caches.filter((c) => c.path !== path) });
    else setError(`${path}: ${out.error}`);
    refreshHistory();
  }

  async function clearDocker(id: string) {
    try {
      await emptyDocker(id);
      setData((d) => d && { ...d, dockerPantry: d.dockerPantry.filter((x) => x.id !== id) });
      refreshHistory();
    } catch (e) {
      setError(msg(e));
    }
  }

  async function clearToolchain(id: string) {
    try {
      await removeToolchain(id, permanent);
      setData((d) => d && { ...d, toolchains: d.toolchains.filter((x) => x.id !== id) });
      refreshHistory();
    } catch (e) {
      setError(msg(e));
    }
  }

  async function searchDups() {
    setDupSearch(0);
    setError(null);
    try {
      setDups(await findDuplicates(roots, ignore, setDupSearch));
    } catch (e) {
      setError(msg(e));
    } finally {
      setDupSearch(null);
    }
  }

  async function trashCopies(g: DuplicateGroup, copies: string[]) {
    setRemoving((s) => new Set([...s, ...copies]));
    for (const copy of copies) {
      try {
        await removeDuplicate(g.keep.path, copy, permanent);
        setDups((d) => {
          if (!d) return d;
          const groups = d.groups
            .map((x) => (x.keep.path !== g.keep.path ? x : { ...x, copies: x.copies.filter((c) => c.path !== copy), wastedBytes: x.wastedBytes - x.sizeBytes }))
            .filter((x) => x.copies.length > 0);
          return { ...d, groups, wastedBytes: groups.reduce((s, x) => s + x.wastedBytes, 0) };
        });
      } catch (e) {
        setError(`${copy}: ${msg(e)}`);
      } finally {
        setRemoving((s) => { const n = new Set(s); n.delete(copy); return n; });
      }
    }
    refreshHistory();
  }

  const tabs: { id: Tab; label: string; badge: string }[] = [
    { id: "awake", label: t().tabAwake, badge: `${projects.length}` },
    { id: "asleep", label: t().tabAsleep, badge: sleeping.length ? `${sleeping.length} · ${bytes(freedBytes)}` : "0" },
    { id: "ai", label: t().tabAi, badge: data?.ai.totalBytes ? bytes(data.ai.totalBytes) : "" },
    { id: "pantry", label: t().tabPantry, badge: bytes(pantryBytes) },
    { id: "dups", label: t().tabDups, badge: dups ? bytes(dups.wastedBytes) : "" },
    { id: "history", label: t().tabHistory, badge: hist?.freedBytes ? bytes(hist.freedBytes) : "" },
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
                {x.label} {x.badge && <span className="badge">{x.badge}</span>}
              </button>
            ))}
          </nav>
        )}
        <div className="folder">
          <Folders roots={roots} ignore={ignore} disabled={scanning != null} onChange={changeFolders} />
          <button className="primary" onClick={() => runScan()} disabled={scanning != null || !roots.length}>
            {scanning != null ? t().folders(num(scanning)) : data ? t().rescan : t().find}
          </button>
          <button className="icon-btn" onClick={() => setSettingsOpen(true)} title={t().settings} aria-label={t().settings}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </header>

      <main>
        {update && (
          <div className="update-bar">
            <span>{t().updateReady(update.version)}</span>
            {installing ? (
              <span className="muted">{installing.pct == null ? t().updating : t().updatingPct(installing.pct)}</span>
            ) : (
              <span>
                <button className="link" onClick={() => setUpdate(null)}>{t().later}</button>
                <button className="primary" onClick={installUpdate}>{t().installUpdate}</button>
              </span>
            )}
          </div>
        )}

        {error && <pre className="error" onClick={() => setError(null)}>{error}</pre>}

        {log && (
          <div className={`log-panel ${log.error ? "failed" : ""}`}>
            <div className="log-head">
              <strong>{log.error ? t().didntWake(log.name) : log.done ? t().isAwake(log.name) : t().wakingName(log.name)}</strong>
              {(log.done || log.error) && (
                <span className="log-actions">
                  {log.done && log.record && (
                    <button className="link" onClick={() => { askSleep([asProject(log.record!)]); setLog(null); }}>{t().sleepAgain}</button>
                  )}
                  <button className="link" onClick={() => setLog(null)}>{t().close}</button>
                </span>
              )}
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
              {selection.length ? (
                <div className="selection-actions">
                  <button className="link small" onClick={() => setSelected(new Set())}>{t().clearSelection}</button>
                  <button className="primary big" onClick={() => askSleep(selection)}>
                    {t().sleepSelected(selection.length, bytes(selection.reduce((s, p) => s + p.totalBytes, 0)))}
                  </button>
                </div>
              ) : (
                <button className="primary big" disabled={!ready.some((p) => !queued.has(p.root) && busy !== p.root)} onClick={sleepAll}>
                  {t().sleepAll(ready.length)}
                </button>
              )}
            </section>
            <div className="sortbar small muted">
              <input className="search" type="search" placeholder={t().search} value={query} onChange={(e) => setQuery(e.target.value)} />
              <span className="spacer" />
              {t().sortBy}
              <span className="seg">
                <button className={sortBy === "size" ? "on" : ""} onClick={() => setSortBy("size")}>{t().bySize}</button>
                <button className={sortBy === "age" ? "on" : ""} onClick={() => setSortBy("age")}>{t().byAge}</button>
              </span>
            </div>
            <section className="grid">
              {shown.length ? shown.map((p) => (
                <ProjectCard key={p.root} p={p} roots={data.roots} ready={isReady(p)} busy={busy === p.root}
                  queued={queued.has(p.root)} keptAwake={keepAwake.has(p.root)} sleepsSoon={p.root in pending} onToggleKeepAwake={toggleKeepAwake}
                  selected={selected.has(p.root)} onSelect={toggleSelect}
                  onSleep={(p) => askSleep([p])} onCancel={cancel} />
              )) : <p className="muted">{projects.length ? t().noMatch(query) : t().allAsleep}</p>}
            </section>
          </>
        ) : tab === "asleep" ? (
          <>
            {sleeping.length > 0 && <p className="muted small">{t().trashHint}</p>}
            <Burrow sleeping={[...sleeping].sort((a, b) => b.freedBytes - a.freedBytes)} waking={busy} queued={queued} onWake={setWakeAsk} onCancel={cancel} onUndo={doUndo} trashDays={trashDays} />
          </>
        ) : tab === "history" ? (
          <History h={hist} />
        ) : tab === "ai" ? (
          <Ai ai={data.ai} permanent={permanent} onChange={(ai) => setData((d) => d && { ...d, ai })} onError={setError} onFreed={refreshHistory} />
        ) : tab === "dups" ? (
          <Duplicates roots={roots} report={dups} searching={dupSearch} removing={removing}
            onSearch={searchDups} onRemove={trashCopies} />
        ) : (
          <Pantry caches={data.caches} docker={data.dockerPantry} toolchains={data.toolchains} onEmpty={clearCache} onEmptyDocker={clearDocker} onRemoveToolchain={clearToolchain} />
        )}
      </main>

      {wakeAsk && (
        <WakeConfirm record={wakeAsk} onCancel={() => setWakeAsk(null)}
          onConfirm={() => { doWake(wakeAsk); setWakeAsk(null); }} />
      )}

      {confirm && (
        <SleepConfirm plans={confirm.plans} error={confirm.error} permanent={permanent}
          onConfirm={confirmSleep} onCancel={() => setConfirm(null)} />
      )}

      {data && (
        <footer className="bottom small muted">
          {permanent ? (
            <button type="button" className="link warn" onClick={() => setSettingsOpen(true)}>{t().permanentOn}</button>
          ) : <span />}
          <span>{t().scanned(num(data.dirsVisited))}</span>
        </footer>
      )}
      {settingsOpen && (
        <Settings permanent={permanent} onPermanent={setPermanent} desktop={inTauri}
          autoSleep={autoSleep} onAutoSleep={setAutoSleep} trashDays={trashDays} onTrashDays={setTrashDays}
          atLogin={atLogin} onAtLogin={toggleLaunchAtLogin} onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}
