/**
 * The system Trash from Node, with the same tickets as the app (src-tauri/src/trashcan.rs), so
 * the app and the CLI can each undo a sleep the other did:
 * - macOS: the item's path inside the Trash;
 * - Linux: the path of its `.trashinfo` file (freedesktop.org Trash spec, as the `trash` crate);
 * - Windows: no ticket. The folder goes to the Recycle Bin, and the app or Explorer puts it back.
 */
import { execFile } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import { basename, dirname, join } from "node:path";

export interface Trashcan {
  trash(path: string, label?: string): Promise<string | null>;
  restore(ticket: string, to: string): Promise<void>;
  purge(ticket: string): Promise<void>;
}

const exec = (cmd: string, args: string[]) =>
  new Promise<string>((resolve, reject) =>
    execFile(cmd, args, { maxBuffer: 1 << 20 }, (err, stdout, stderr) => (err ? reject(new Error(stderr.trim() || err.message)) : resolve(stdout))),
  );

async function exists(p: string) {
  return (await fs.lstat(p).catch(() => null)) !== null;
}

/** `name`, or `name 2`, `name 3`… the first that is free in `dir`. */
async function freeName(dir: string, name: string, suffix = ""): Promise<string> {
  for (let i = 1; ; i++) {
    const n = i === 1 ? name : `${name} ${i}`;
    if (!(await exists(join(dir, n + suffix)))) return n;
  }
}

async function rmAny(p: string) {
  await fs.rm(p, { recursive: true, force: true });
}

export function macTrash(home: string): Trashcan {
  return {
    async trash(path, label) {
      // As the app: rename to a readable label first ("my-app · node_modules"), since Finder hides
      // dot folders and a bare `node_modules` says nothing in the Trash.
      const usable = label && !label.includes("/") && !label.startsWith(".");
      const labelled = usable ? join(dirname(path), label) : null;
      const target = labelled && !(await exists(labelled)) && (await fs.rename(path, labelled).then(() => true, () => false)) ? labelled : path;
      try {
        if (existsSync("/usr/bin/trash")) {
          // macOS 15+: `trash -v` says where the item landed.
          const out = await exec("/usr/bin/trash", ["-v", target]);
          return out.match(/ to "(.*)"\s*$/m)?.[1] ?? null;
        }
        // Older macOS: move it into the user's Trash ourselves (same disk as the home folder only).
        const bin = join(home, ".Trash");
        const to = join(bin, await freeName(bin, basename(target)));
        await fs.rename(target, to);
        return to;
      } catch (e) {
        if (target !== path) await fs.rename(target, path).catch(() => {});
        throw e;
      }
    },
    async restore(ticket, to) {
      if (await exists(to)) throw new Error(`${to} already exists`);
      if (!(await exists(ticket))) throw new Error("no longer in the Trash");
      await fs.rename(ticket, to);
    },
    async purge(ticket) {
      // Only ever delete inside a Trash: a damaged ticket must not become `rm -rf` elsewhere.
      const parts = ticket.split("/");
      if (parts.at(-2) !== ".Trash" && !parts.includes(".Trashes")) throw new Error(`${ticket} is not in the Trash`);
      await rmAny(ticket);
    },
  };
}

/** The home Trash of the freedesktop.org spec: `files/` holds the items, `info/` where each came from. */
export function linuxTrash(home: string, env = process.env): Trashcan {
  const bin = join(env.XDG_DATA_HOME || join(home, ".local/share"), "Trash");
  const filesOf = (ticket: string) => join(bin, "files", basename(ticket, ".trashinfo"));
  const isOurs = (ticket: string) => dirname(ticket) === join(bin, "info") && ticket.endsWith(".trashinfo");
  return {
    async trash(path) {
      await fs.mkdir(join(bin, "files"), { recursive: true });
      await fs.mkdir(join(bin, "info"), { recursive: true });
      const name = await freeName(join(bin, "files"), basename(path));
      const info = join(bin, "info", `${name}.trashinfo`);
      const date = new Date().toISOString().slice(0, 19);
      const encoded = path.split("/").map(encodeURIComponent).join("/");
      await fs.writeFile(info, `[Trash Info]\nPath=${encoded}\nDeletionDate=${date}\n`, { flag: "wx" });
      try {
        await fs.rename(path, join(bin, "files", name));
      } catch (e) {
        await fs.rm(info, { force: true });
        if ((e as NodeJS.ErrnoException).code === "EXDEV") throw new Error("this folder is on another disk than your Trash: use --permanent");
        throw e;
      }
      return info;
    },
    async restore(ticket, to) {
      if (!isOurs(ticket)) throw new Error(`${ticket} is not in the Trash`);
      if (await exists(to)) throw new Error(`${to} already exists`);
      if (!(await exists(filesOf(ticket)))) throw new Error("no longer in the Trash");
      await fs.rename(filesOf(ticket), to);
      await fs.rm(ticket, { force: true });
    },
    async purge(ticket) {
      if (!isOurs(ticket)) throw new Error(`${ticket} is not in the Trash`);
      await rmAny(filesOf(ticket));
      await fs.rm(ticket, { force: true });
    },
  };
}

export function windowsTrash(): Trashcan {
  return {
    async trash(path) {
      const p = path.replace(/'/g, "''");
      await exec("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-Command",
        `Add-Type -AssemblyName Microsoft.VisualBasic; if (Test-Path -LiteralPath '${p}' -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('${p}', 'OnlyErrorDialogs', 'SendToRecycleBin') } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${p}', 'OnlyErrorDialogs', 'SendToRecycleBin') }`,
      ]);
      return null;
    },
    async restore() {
      throw new Error("put it back from the Recycle Bin, or with the Marmotte app");
    },
    async purge() {},
  };
}
