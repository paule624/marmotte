import { Channel, invoke } from "@tauri-apps/api/core";
import type { Entry, RunResult, Stat, Sys } from "./core/sys";

/** The engine's `Sys`, backed by the small Rust commands in src-tauri. */
export async function tauriSys(): Promise<Sys> {
  const info = await invoke<{ os: string; home: string; dataDir: string }>("sys_info");
  return {
    ...info,
    list: (dirs, opts) =>
      dirs.length ? invoke<(Entry[] | null)[]>("sys_list", { dirs, details: !!opts?.details }) : Promise.resolve([]),
    hash: (files, firstBytes) =>
      files.length ? invoke<(string | null)[]>("sys_hash", { files, firstBytes: firstBytes ?? null }) : Promise.resolve([]),
    stat: (paths) => (paths.length ? invoke<(Stat | null)[]>("sys_stat", { paths }) : Promise.resolve([])),
    readText: (path) => invoke<string | null>("sys_read_text", { path }),
    writeText: (path, text) => invoke("sys_write_text", { path, text }),
    rename: (from, to) => invoke("sys_rename", { from, to }),
    dirSize: (dirs) => (dirs.length ? invoke<number[]>("sys_dir_size", { dirs }) : Promise.resolve([])),
    remove: (path, permanent, label) => invoke<string | null>("sys_remove", { path, permanent, label: label ?? null }),
    restore: (ticket, to) => invoke("sys_restore", { ticket, to }),
    purge: (ticket) => invoke("sys_purge", { ticket }),
    run: (cmd, cwd, onLine) => {
      const onLineChannel = new Channel<string>();
      if (onLine) onLineChannel.onmessage = onLine;
      return invoke<RunResult>("sys_run", { cmd, cwd: cwd ?? null, stream: !!onLine, onLine: onLineChannel });
    },
  };
}
