/**
 * What Marmotte has done, kept in `history.toml` in the app's data folder: every sleep, wake and
 * clean-up, with the bytes it freed (or brought back, for a wake).
 */
import { parse, stringify } from "smol-toml";
import type { Sys } from "./sys";

export type EventKind = "sleep" | "wake" | "cache" | "docker" | "toolchain" | "duplicate";

export interface HistoryEvent {
  /** Seconds since the epoch. */
  at: number;
  kind: EventKind;
  /** The project, cache, image set, toolchain or file. */
  name: string;
  bytes: number;
  /** True when Marmotte did it on its own (automatic sleep). */
  auto?: boolean;
}

export interface HistorySummary {
  /** Everything freed since the first use, wakes not subtracted: what Marmotte saved you from cleaning by hand. */
  freedBytes: number;
  /** Freed minus brought back by wakes: what is free on the disk right now thanks to Marmotte. */
  netBytes: number;
  /** Freed per month, oldest first, `YYYY-MM`. */
  months: { month: string; freedBytes: number }[];
  /** The most recent events first. */
  events: HistoryEvent[];
}

/** Older events are dropped past this count; the totals stay right because they are kept apart. */
const MAX_EVENTS = 500;

export class History {
  constructor(
    private readonly sys: Sys,
    readonly file: string,
    public events: HistoryEvent[] = [],
    /** Totals of events dropped from the list, so the summary never shrinks. */
    private dropped = { freed: 0, net: 0 },
  ) {}

  static async open(sys: Sys, file: string): Promise<History> {
    const text = await sys.readText(file);
    try {
      const doc = text ? (parse(text) as { dropped?: { freed?: number; net?: number }; event?: Partial<HistoryEvent>[] }) : {};
      const events = (doc.event ?? [])
        .filter((e) => e.kind && e.name !== undefined)
        .map((e) => ({ at: Number(e.at ?? 0), kind: e.kind as EventKind, name: String(e.name), bytes: Number(e.bytes ?? 0), ...(e.auto ? { auto: true } : {}) }));
      return new History(sys, file, events, { freed: Number(doc.dropped?.freed ?? 0), net: Number(doc.dropped?.net ?? 0) });
    } catch {
      return new History(sys, file);
    }
  }

  async add(e: HistoryEvent): Promise<void> {
    this.events.push(e);
    while (this.events.length > MAX_EVENTS) {
      const old = this.events.shift()!;
      this.dropped.freed += old.kind === "wake" ? 0 : old.bytes;
      this.dropped.net += old.kind === "wake" ? -old.bytes : old.bytes;
    }
    await this.sys.writeText(this.file, stringify({ dropped: this.dropped, event: this.events }));
  }

  /**
   * Adds the sleeps the history never saw: projects put to sleep before it existed (v0.2 and
   * earlier) are still in the burrow, and the report should count them. Returns true if any.
   */
  async backfill(sleeping: { name: string; sleptAt: number; freedBytes: number }[]): Promise<boolean> {
    const missing = sleeping.filter(
      (r) => !this.events.some((e) => e.kind === "sleep" && e.name === r.name && Math.abs(e.at - r.sleptAt) < 600),
    );
    if (!missing.length) return false;
    for (const r of missing) this.events.push({ at: r.sleptAt, kind: "sleep", name: r.name, bytes: r.freedBytes });
    this.events.sort((a, b) => a.at - b.at);
    await this.sys.writeText(this.file, stringify({ dropped: this.dropped, event: this.events }));
    return true;
  }

  summary(): HistorySummary {
    let freed = this.dropped.freed;
    let net = this.dropped.net;
    const byMonth = new Map<string, number>();
    for (const e of this.events) {
      if (e.kind === "wake") {
        net -= e.bytes;
        continue;
      }
      freed += e.bytes;
      net += e.bytes;
      const month = new Date(e.at * 1000).toISOString().slice(0, 7);
      byMonth.set(month, (byMonth.get(month) ?? 0) + e.bytes);
    }
    return {
      freedBytes: freed,
      netBytes: Math.max(0, net),
      months: [...byMonth].sort(([a], [b]) => a.localeCompare(b)).map(([month, freedBytes]) => ({ month, freedBytes })),
      events: [...this.events].reverse(),
    };
  }
}
