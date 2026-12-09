/** What only the desktop app does: the menu bar, notifications, launch at login. No-ops in the browser demo. */
import { inTauri } from "./api";

/** One line of the menu bar menu. Ids starting with `win:` also bring the window to the front. */
export type TrayEntry =
  | { kind: "item"; id: string; text: string; enabled?: boolean; accelerator?: string }
  | { kind: "check"; id: string; text: string; checked: boolean }
  | { kind: "submenu"; text: string; items: TrayEntry[] }
  | { kind: "separator" };

export async function setTrayMenu(entries: TrayEntry[], tooltip: string): Promise<void> {
  if (!inTauri) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("set_tray_menu", { entries, tooltip }).catch(() => {});
}

/** Clicks on the menu bar menu. Returns a function that stops listening. */
export async function onTrayAction(handler: (id: string) => void): Promise<() => void> {
  if (!inTauri) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<string>("tray-action", (e) => handler(e.payload));
}

/** Show a system notification, asking for permission the first time. */
export async function notify(title: string, body: string): Promise<void> {
  if (!inTauri) return;
  try {
    const n = await import("@tauri-apps/plugin-notification");
    let ok = await n.isPermissionGranted();
    if (!ok) ok = (await n.requestPermission()) === "granted";
    if (ok) n.sendNotification({ title, body });
  } catch {
    // Notifications are a bonus: never break the app for them.
  }
}

export async function launchAtLogin(): Promise<boolean | null> {
  if (!inTauri) return null;
  try {
    const a = await import("@tauri-apps/plugin-autostart");
    return await a.isEnabled();
  } catch {
    return null; // not available on this platform
  }
}

export async function setLaunchAtLogin(on: boolean): Promise<void> {
  const a = await import("@tauri-apps/plugin-autostart");
  await (on ? a.enable() : a.disable());
}

const NOTIFIED = "marmotte.notified";

/**
 * Projects that became ready since the last notification. Each project is announced once;
 * one that is woken up or touched again can be announced again later.
 */
export function newlyReady(readyRoots: string[]): string[] {
  let before: string[] = [];
  try {
    before = JSON.parse(localStorage.getItem(NOTIFIED) ?? "[]");
  } catch {
    // start over
  }
  const fresh = readyRoots.filter((r) => !before.includes(r));
  try {
    localStorage.setItem(NOTIFIED, JSON.stringify(readyRoots));
  } catch {
    // storage unavailable: we may notify twice, that's all
  }
  return fresh;
}

export interface Update {
  version: string;
  /** Downloads, installs and restarts the app. */
  install: (onProgress: (pct: number | null) => void) => Promise<void>;
}

/** A newer signed release on GitHub, if any. Never throws: no network means no update. */
export async function checkUpdate(): Promise<Update | null> {
  if (!inTauri) return null;
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const u = await check();
    if (!u) return null;
    return {
      version: u.version,
      install: async (onProgress) => {
        // Ask again right before installing: the files may have changed since the first check
        // (hours ago), and an old signature with new files fails verification.
        const fresh = (await check()) ?? u;
        let total = 0;
        let got = 0;
        await fresh.downloadAndInstall((e) => {
          if (e.event === "Started") total = e.data.contentLength ?? 0;
          else if (e.event === "Progress") {
            got += e.data.chunkLength;
            onProgress(total ? Math.round((got / total) * 100) : null);
          }
        });
        const { relaunch } = await import("@tauri-apps/plugin-process");
        await relaunch();
      },
    };
  } catch {
    return null;
  }
}
