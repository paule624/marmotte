/** What only the desktop app does: the menu bar, notifications, launch at login. No-ops in the browser demo. */
import { inTauri } from "./api";

export async function setTrayText(status: string, open: string, quit: string): Promise<void> {
  if (!inTauri) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("set_tray_text", { status, open, quit }).catch(() => {});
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
        let total = 0;
        let got = 0;
        await u.downloadAndInstall((e) => {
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
