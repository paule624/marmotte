/**
 * Everything the engine needs from the machine. The app provides it through a few small Rust
 * commands (src-tauri), the tests through Node (tests/node-sys.ts). No logic lives behind it.
 */
export type EntryKind = "dir" | "file" | "symlink";

export interface Entry {
  name: string;
  kind: EntryKind;
  /** With `{ details: true }` only: bytes, mtime in seconds, and a file identity (device:inode). */
  size?: number;
  mtime?: number;
  id?: string;
}

export interface Stat {
  kind: EntryKind;
  /** Last modification, in seconds since the epoch. */
  mtime: number;
}

export interface RunResult {
  ok: boolean;
  /** stdout only (with `onLine`, stdout and stderr merged). */
  output: string;
}

export interface Sys {
  /** "macos", "linux", "android"… */
  os: string;
  home: string;
  /** Where Marmotte keeps its own files (burrow.toml). */
  dataDir: string;
  /** The entries of each folder, or null when it cannot be read. One round trip for all. */
  list(dirs: string[], opts?: { details?: boolean }): Promise<(Entry[] | null)[]>;
  /** lstat of each path (symlinks are not followed), or null when it does not exist. */
  stat(paths: string[]): Promise<(Stat | null)[]>;
  readText(path: string): Promise<string | null>;
  /** Creates the parent folders. */
  writeText(path: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  /** Bytes each folder really takes on disk, without following symlinks. */
  dirSize(dirs: string[]): Promise<number[]>;
  /**
   * A BLAKE3 hash of each file (of its first `firstBytes` bytes if given), or null when it
   * cannot be read.
   */
  hash(files: string[], firstBytes?: number): Promise<(string | null)[]>;
  /**
   * Move a folder or a file to the Trash, or delete it for good. Throws on failure. Returns a
   * ticket for `restore` when it went to the Trash and the system says where (null otherwise).
   * `label`: a readable name for it in the Trash, where the system supports it (macOS).
   */
  remove(path: string, permanent: boolean, label?: string): Promise<string | null>;
  /** Put back from the Trash what `remove` moved there, at `to`. Throws if `to` exists. */
  restore(ticket: string, to: string): Promise<void>;
  /** Delete for good, from the Trash, what `remove` moved there. Already gone is fine. */
  purge(ticket: string): Promise<void>;
  /**
   * Run `cmd` in a login shell (so a GUI app gets the same PATH as a terminal: nvm, Homebrew,
   * Docker Desktop…), in `cwd`. `onLine` gets each output line as it comes.
   */
  run(cmd: string, cwd?: string | null, onLine?: (line: string) => void): Promise<RunResult>;
}

/** `C:\\Users\\pe` → `C:/Users/pe`. Windows accepts `/`, and the engine only splits on it. */
export const toPosix = (p: string) => p.replace(/\\/g, "/");

/** Paths are POSIX on every platform Marmotte runs on (Windows ones use `/` too, see `toPosix`). */
export const path = {
  join: (...parts: string[]) => parts.filter(Boolean).join("/").replace(/\/+/g, "/"),
  parent: (p: string) => {
    const i = p.replace(/\/+$/, "").lastIndexOf("/");
    return i <= 0 ? (p.startsWith("/") ? "/" : "") : p.slice(0, i);
  },
  name: (p: string) => p.replace(/\/+$/, "").split("/").pop() ?? "",
  relative: (from: string, to: string) =>
    to === from ? "." : to.startsWith(from.replace(/\/$/, "") + "/") ? to.slice(from.replace(/\/$/, "").length + 1) : to,
};

export async function exists(sys: Sys, p: string): Promise<boolean> {
  return (await sys.stat([p]))[0] !== null;
}

export async function isDir(sys: Sys, p: string): Promise<boolean> {
  return (await sys.stat([p]))[0]?.kind === "dir";
}

export const now = () => Math.floor(Date.now() / 1000);
