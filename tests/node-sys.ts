import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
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
    list: (dirs, opts) =>
      Promise.all(
        dirs.map((d) =>
          fs
            .readdir(d, { withFileTypes: true })
            .then((es) =>
              Promise.all(
                es.map(async (e): Promise<Entry> => {
                  const entry: Entry = { name: e.name, kind: kindOf(e) };
                  if (!opts?.details) return entry;
                  const s = await fs.lstat(join(d, e.name));
                  return { ...entry, size: s.size, mtime: Math.floor(s.mtimeMs / 1000), id: `${s.dev}:${s.ino}` };
                }),
              ),
            )
            .catch(() => null),
        ),
      ),
    // sha256 stands in for BLAKE3: the engine only compares hashes.
    hash: (files, firstBytes) =>
      Promise.all(
        files.map(async (f) => {
          try {
            const buf = await fs.readFile(f);
            return createHash("sha256").update(firstBytes ? buf.subarray(0, firstBytes) : buf).digest("hex");
          } catch {
            return null;
          }
        }),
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
    // The Trash is a folder in dataDir; the ticket is where the item landed, as on macOS.
    remove: async (p, permanent) => {
      if (permanent) {
        await fs.rm(p, { recursive: true });
        return null;
      }
      const to = join(dataDir, ".Trash", `${Date.now()}-${Math.random().toString(36).slice(2)}`);
      await fs.mkdir(dirname(to), { recursive: true });
      await fs.rename(p, to);
      return to;
    },
    purge: (ticket) => fs.rm(ticket, { recursive: true, force: true }),
    restore: async (ticket, to) => {
      if (await fs.lstat(to).catch(() => null)) throw new Error(`${to} already exists`);
      await fs.rename(ticket, to);
    },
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
