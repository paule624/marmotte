/**
 * Automatic sleep: projects idle for long enough are announced first, then put to sleep
 * a day later if they are still idle. Keeping a project awake, or touching it, cancels it.
 */
export interface AutoSleep {
  on: boolean;
  /** Idle for at least this many days. */
  days: number;
}

/** Projects announced, and when (seconds since the epoch). */
export type Pending = Record<string, number>;

/** How long between the notification and the actual sleep. */
export const GRACE_SECS = 24 * 60 * 60;

export interface Step {
  /** Newly idle projects to announce now. */
  announce: string[];
  /** Announced long enough ago, and still idle: put them to sleep. */
  sleep: string[];
  pending: Pending;
}

/** One round, after a scan: `candidates` are the projects idle for long enough right now. */
export function autoSleepStep(candidates: string[], pending: Pending, now: number, grace = GRACE_SECS): Step {
  const next: Pending = {};
  const announce: string[] = [];
  const sleep: string[] = [];
  for (const root of candidates) {
    const since = pending[root];
    if (since === undefined) {
      next[root] = now;
      announce.push(root);
    } else if (now - since >= grace) {
      sleep.push(root);
    } else {
      next[root] = since;
    }
  }
  // A project that is no longer a candidate (touched, kept awake, gone) is forgotten.
  return { announce, sleep, pending: next };
}

const KEY = "marmotte.autosleep.pending";

export function loadPending(): Pending {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Pending) : {};
  } catch {
    return {};
  }
}

export function savePending(p: Pending): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // storage unavailable
  }
}
