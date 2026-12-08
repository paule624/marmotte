export type Mood = "awake" | "drowsy" | "asleep";

/** The mascot, drawn in code. Awake (eyes open), drowsy (half-closed) or asleep (curled up). */
export function Marmot({ mood, size = 64 }: { mood: Mood; size?: number }) {
  if (mood === "asleep") {
    return (
      <svg width={size} height={size * 0.75} viewBox="0 0 80 60" aria-hidden className="marmot asleep">
        <ellipse cx="40" cy="38" rx="30" ry="19" fill="#9c6c45" />
        <path d="M14 40q-4-14 10-18" stroke="#7a5233" strokeWidth="7" fill="none" strokeLinecap="round" />
        <ellipse cx="52" cy="36" rx="15" ry="13" fill="#c08f63" />
        <circle cx="62" cy="26" r="4" fill="#9c6c45" />
        <path d="M47 35q3 2.5 6 0M56 35q3 2.5 6 0" stroke="#3b2a1e" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <ellipse cx="58" cy="41" rx="2.5" ry="1.6" fill="#3b2a1e" />
        <text x="66" y="14" className="zz">z</text>
        <text x="73" y="7" className="zz small">z</text>
      </svg>
    );
  }
  const eyes =
    mood === "awake" ? (
      <>
        <circle cx="25" cy="28" r="3" fill="#2b1d12" />
        <circle cx="39" cy="28" r="3" fill="#2b1d12" />
        <circle cx="26" cy="27" r="1" fill="#fff" />
        <circle cx="40" cy="27" r="1" fill="#fff" />
      </>
    ) : (
      <>
        <path d="M21 28h8M35 28h8" stroke="#2b1d12" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M21 26q4-2 8 0M35 26q4-2 8 0" stroke="#7a5233" strokeWidth="1.5" fill="none" />
      </>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={`marmot ${mood}`}>
      <ellipse cx="32" cy="48" rx="20" ry="14" fill="#9c6c45" />
      <circle cx="16" cy="16" r="5" fill="#9c6c45" />
      <circle cx="48" cy="16" r="5" fill="#9c6c45" />
      <circle cx="16" cy="16" r="2.4" fill="#6b4529" />
      <circle cx="48" cy="16" r="2.4" fill="#6b4529" />
      <ellipse cx="32" cy="29" rx="18" ry="16" fill="#c08f63" />
      <ellipse cx="32" cy="37" rx="9" ry="6.5" fill="#ecd7bb" />
      {eyes}
      <ellipse cx="32" cy="34" rx="3" ry="2" fill="#2b1d12" />
      <rect x="29.5" y="37.5" width="5" height="4" rx="1" fill="#fff" />
      <ellipse cx="24" cy="52" rx="4" ry="3" fill="#7a5233" />
      <ellipse cx="40" cy="52" rx="4" ry="3" fill="#7a5233" />
    </svg>
  );
}
