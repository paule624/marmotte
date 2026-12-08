import type { SleepRecord } from "./api";
import { bytes, date } from "./format";
import { Marmot } from "./Marmot";

interface Props {
  sleeping: SleepRecord[];
  waking: string | null;
  disabled: boolean;
  onWake: (r: SleepRecord) => void;
}

/** The burrow: sleeping projects, each curled up in its own chamber. */
export function Burrow({ sleeping, waking, disabled, onWake }: Props) {
  const freed = sleeping.reduce((s, r) => s + r.freedBytes, 0);
  return (
    <section className="burrow">
      <div className="burrow-head">
        <h2>The burrow</h2>
        <span>
          {sleeping.length
            ? `${sleeping.length} project${sleeping.length > 1 ? "s" : ""} asleep · ${bytes(freed)} freed`
            : "Nobody is sleeping yet. Put a project to sleep and it curls up down here."}
        </span>
      </div>
      <div className="chambers">
        {sleeping.map((r) => (
          <div key={r.project} className={`chamber ${waking === r.project ? "waking" : ""}`}>
            <Marmot mood="asleep" size={84} />
            <div className="chamber-name" title={r.project}>{r.name}</div>
            <div className="chamber-meta">Since {date(r.sleptAt)} · {bytes(r.freedBytes)}</div>
            <div className="chamber-cmds">
              {r.wake.length ? r.wake.map((c) => <code key={c.cwd + c.run}>{c.run}</code>) : <span>rebuilds on next build</span>}
            </div>
            <button className="wake" disabled={disabled} onClick={() => onWake(r)}>
              {waking === r.project ? "Waking…" : "Wake up"}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
