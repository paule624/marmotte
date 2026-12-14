/**
 * The engine's `Sys` on Node: what src-tauri does for the app, for the command line. Same data
 * folder as the app, so both see the same projects asleep and the same history.
 */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Entry, EntryKind, RunResult, Sys } from "../../src/core/sys";
import { toPosix } from "../../src/core/sys";
import { linuxTrash, macTrash, windowsTrash, type Trashcan } from "./trash";

/** The app's bundle identifier (src-tauri/tauri.conf.json): its data folder is named after it. */
const APP_ID = "fr.paulemile.marmotte";

const kindOf = (d: { isSymbolicLink(): boolean; isDirectory(): boolean }): EntryKind =>
  d.isSymbolicLink() ? "symlink" : d.isDirectory() ? "dir" : "file";

export function osName(platform: string = process.platform): string {
  return platform === "darwin" ? "macos" : platform === "win32" ? "windows" : platform;
}

/** Where the app keeps burrow.toml and history.toml (Tauri's `app_data_dir`). */
export function appDataDir(os: string, home: string, env = process.env): string {
  if (os === "macos") return join(home, "Library/Application Support", APP_ID);
  if (os === "windows") return join(env.APPDATA ? toPosix(env.APPDATA) : join(home, "AppData/Roaming"), APP_ID);
  return join(env.XDG_DATA_HOME || join(home, ".local/share"), APP_ID);
}

/** Bytes on disk of a folder, without following symlinks (blocks, as the app counts them). */
async function walkSize(p: string): Promise<number> {
  const st = await fs.lstat(p).catch(() => null);
  if (!st) return 0;
  if (!st.isDirectory()) return st.blocks ? st.blocks * 512 : st.size;
  const entries = await fs.readdir(p).catch(() => [] as string[]);
  let total = 0;
  for (let i = 0; i < entries.length; i += 64) {
    const sizes = await Promise.all(entries.slice(i, i + 64).map((e) => walkSize(join(p, e))));
    total += sizes.reduce((a, b) => a + b, 0);
  }
  return total;
}

/** `du -sk` is much faster than walking in JavaScript on big node_modules. */
function duSize(p: string): Promise<number> {
  return new Promise((resolve) =>
    execFile("du", ["-sk", p], { maxBuffer: 1 << 20 }, (err, stdout) => {
      const kb = Number(stdout.split("\t")[0]);
      if (err && !stdout) walkSize(p).then(resolve);
      else resolve(Number.isFinite(kb) ? kb * 1024 : 0);
    }),
  );
}

/** Runs `tasks` with at most `n` at a time, keeping their order. */
async function pool<T>(items: string[], n: number, task: (s: string) => Promise<T>): Promise<T[]> {
  const out: T[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await task(items[i]);
    }
  }));
  return out;
}

function hashFile(file: string, firstBytes?: number): Promise<string | null> {
  return new Promise((resolve) => {
    const h = createHash("sha256");
    createReadStream(file, firstBytes ? { end: firstBytes - 1 } : {})
      .on("data", (b) => h.update(b))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", () => resolve(null));
  });
}

/**
 * A login shell on Unix (nvm, Homebrew… on the PATH, as in a terminal), PowerShell on Windows, as
 * src-tauri does. With `merge`, stderr joins stdout.
 */
function shell(os: string, cmd: string, merge: boolean): [string, string[]] {
  if (os === "windows") {
    const body = merge ? `& { ${cmd} } 2>&1 | ForEach-Object { "$_" }` : cmd;
    return ["powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command",
      `[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'; ${body}; if ($LASTEXITCODE) { exit $LASTEXITCODE } elseif (-not $?) { exit 1 }`]];
  }
  return [process.env.SHELL || "/bin/sh", ["-lc", merge ? `${cmd} 2>&1` : cmd]];
}

export function nodeSys(opts: { os?: string; home?: string; dataDir?: string; trash?: Trashcan } = {}): Sys {
  const os = opts.os ?? osName();
  const home = opts.home ?? toPosix(homedir());
  const dataDir = opts.dataDir ?? appDataDir(os, home);
  const bin = opts.trash ?? (os === "macos" ? macTrash(home) : os === "windows" ? windowsTrash() : linuxTrash(home));
  return {
    os,
    home,
    dataDir,
    list: (dirs, o) =>
      Promise.all(
        dirs.map((d) =>
          fs
            .readdir(d, { withFileTypes: true })
            .then((es) =>
              Promise.all(
                es.map(async (e): Promise<Entry> => {
                  const entry: Entry = { name: e.name, kind: kindOf(e) };
                  if (!o?.details) return entry;
                  const s = await fs.lstat(join(d, e.name));
                  return { ...entry, size: s.size, mtime: Math.floor(s.mtimeMs / 1000), id: `${s.dev}:${s.ino}` };
                }),
              ),
            )
            .catch(() => null),
        ),
      ),
    stat: (paths) =>
      Promise.all(paths.map((p) => fs.lstat(p).then((s) => ({ kind: kindOf(s), mtime: Math.floor(s.mtimeMs / 1000) })).catch(() => null))),
    readText: (p) => fs.readFile(p, "utf8").catch(() => null),
    writeText: async (p, text) => {
      await fs.mkdir(dirname(p), { recursive: true });
      await fs.writeFile(p, text);
    },
    rename: (a, b) => fs.rename(a, b),
    dirSize: (dirs) => pool(dirs, 8, os === "windows" ? walkSize : duSize),
    // sha256 stands in for the app's BLAKE3: the engine only compares hashes from the same run.
    hash: (files, firstBytes) => pool(files, 8, (f) => hashFile(f, firstBytes)),
    remove: async (p, permanent, label) => {
      if (!permanent) return bin.trash(p, label);
      await fs.rm(p, { recursive: true });
      return null;
    },
    restore: (ticket, to) => bin.restore(ticket, to),
    purge: (ticket) => bin.purge(ticket),
    run: (cmd, cwd, onLine) =>
      new Promise<RunResult>((resolve) => {
        const [file, args] = shell(os, cmd, !!onLine);
        const child = spawn(file, args, { cwd: cwd ?? undefined, stdio: ["ignore", "pipe", "ignore"] });
        let out = "";
        let pending = "";
        child.stdout.on("data", (b: Buffer) => {
          out += b.toString();
          if (!onLine) return;
          const lines = (pending + b.toString()).split(/\r?\n/);
          pending = lines.pop() ?? "";
          lines.forEach(onLine);
        });
        child.on("close", (code) => {
          if (onLine && pending) onLine(pending);
          resolve({ ok: code === 0, output: out });
        });
        child.on("error", () => resolve({ ok: false, output: "" }));
      }),
  };
}
