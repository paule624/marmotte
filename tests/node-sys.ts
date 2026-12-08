import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import type { Entry, EntryKind, Sys } from "../src/core/sys";

const kindOf = (d: { isSymbolicLink(): boolean; isDirectory(): boolean }): EntryKind =>
  d.isSymbolicLink() ? "symlink" : d.isDirectory() ? "dir" : "file";

async function size(p: string): Promise<number> {
  const st = await fs.lstat(p).catch(() => null);
  if (!st) return 0;
  if (!st.isDirectory()) return st.blocks * 512;
  const entries = await fs.readdir(p);
  const sizes = await Promise.all(entries.map((e) => size(join(p, e))));
  return sizes.reduce((a, b) => a + b, 0);
}

/** A real `Sys` on Node, for the tests. `run` uses /bin/sh, not a login shell. */
export function nodeSys(home: string, dataDir: string, os = "linux"): Sys {
  return {
    os,
    home,
    dataDir,
    list: (dirs) =>
      Promise.all(
        dirs.map((d) =>
          fs
            .readdir(d, { withFileTypes: true })
            .then((es) => es.map((e): Entry => ({ name: e.name, kind: kindOf(e) })))
            .catch(() => null),
        ),
      ),
    stat: (paths) =>
      Promise.all(
        paths.map((p) =>
          fs
            .lstat(p)
            .then((s) => ({ kind: kindOf(s), mtime: Math.floor(s.mtimeMs / 1000) }))
            .catch(() => null),
        ),
      ),
    readText: (p) => fs.readFile(p, "utf8").catch(() => null),
    writeText: async (p, text) => {
      await fs.mkdir(dirname(p), { recursive: true });
      await fs.writeFile(p, text);
    },
    rename: (a, b) => fs.rename(a, b),
    dirSize: (dirs) => Promise.all(dirs.map(size)),
    remove: (p) => fs.rm(p, { recursive: true }),
    run: (cmd, cwd, onLine) =>
      new Promise((resolve) => {
        const child = spawn("/bin/sh", ["-c", onLine ? `${cmd} 2>&1` : cmd], { cwd: cwd ?? undefined });
        let out = "";
        child.stdout.on("data", (b: Buffer) => (out += b.toString()));
        child.on("close", (code) => {
          if (onLine) out.split("\n").filter(Boolean).forEach(onLine);
          resolve({ ok: code === 0, output: out });
        });
        child.on("error", () => resolve({ ok: false, output: "" }));
      }),
  };
}
