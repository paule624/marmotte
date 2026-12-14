import { useState } from "react";
import { cleanCaches, removeAiVersion, type AiOverview } from "./api";
import { bytes } from "./format";
import { t } from "./i18n";
import { Reveal } from "./Reveal";

interface Props {
  ai: AiOverview;
  permanent: boolean;
  /** The tab after something was freed (the item gone, the tool smaller). */
  onChange: (ai: AiOverview) => void;
  onError: (message: string) => void;
  /** Something was freed: the History has a new line. */
  onFreed: () => void;
}

interface Row {
  key: string;
  /** What leaves the tab once it is freed: version ids or cache paths. */
  ids: string[];
  path: string;
  tool: string;
  title: string;
  detail: string;
  caution: boolean;
  size: number;
  free: () => Promise<void>;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What AI tools take on disk: the total per tool, what can be freed, and their conversations (shown only). */
export function Ai({ ai, permanent, onChange, onError, onFreed }: Props) {
  const [busy, setBusy] = useState<Set<string>>(new Set());

  /** The report without `ids`, and `size` taken off its tool. */
  const without = (ids: string[], tool: string, size: number): AiOverview => {
    const tools = ai.tools.map((x) => (x.name === tool ? { ...x, sizeBytes: Math.max(0, x.sizeBytes - size) } : x));
    return {
      ...ai,
      tools,
      totalBytes: tools.reduce((s, x) => s + x.sizeBytes, 0),
      versions: ai.versions.filter((v) => !ids.includes(v.id)),
      caches: ai.caches.filter((c) => !ids.includes(c.path)),
    };
  };

  // Old Claude Code versions: one line, one button. Oldest first, so a failure leaves the newer ones.
  const versions = [...ai.versions].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const rows: Row[] = [
    ...(versions.length
      ? [{
          key: "claude-code-versions", ids: versions.map((v) => v.id), path: versions[0].path.replace(/\/[^/]+$/, ""), tool: versions[0].tool,
          title: t().aiVersions(versions.length),
          detail: `${versions.length > 1 ? t().aiRange(versions[0].label, versions[versions.length - 1].label) : versions[0].label} · ${t().aiVersionHint}`,
          caution: false,
          size: versions.reduce((s, v) => s + v.sizeBytes, 0),
          free: async () => {
            for (const v of versions) await removeAiVersion(v.id, permanent);
          },
        }]
      : []),
    ...ai.caches.map((c) => ({
      key: c.path, ids: [c.path], path: c.path, tool: c.ecosystem, title: c.ruleName, detail: c.hint, caution: c.safety === "caution", size: c.sizeBytes,
      free: async () => {
        const [out] = await cleanCaches([c.path], permanent);
        if (!out.ok) throw new Error(out.error ?? "failed");
      },
    })),
  ].sort((a, b) => Number(a.caution) - Number(b.caution) || b.size - a.size);

  async function free(r: Row) {
    setBusy((s) => new Set([...s, r.key]));
    try {
      await r.free();
      // A cache's tool is named after its ecosystem; Claude Desktop, Claude Code… match the tool list.
      onChange(without(r.ids, r.tool, r.size));
      onFreed();
    } catch (e) {
      onError(`${r.title}: ${msg(e)}`);
    } finally {
      setBusy((s) => { const n = new Set(s); n.delete(r.key); return n; });
    }
  }

  if (!ai.tools.length) return <p className="muted empty-state">{t().aiEmpty}</p>;
  const biggest = ai.tools[0]?.sizeBytes || 1;
  return (
    <div className="pantry ai">
      <p className="ai-total"><strong>{bytes(ai.totalBytes)}</strong> {t().aiTotal}</p>
      <p className="muted small">{t().aiIntro}</p>

      <div className="ai-tools">
        {ai.tools.map((x) => (
          <div key={x.name} className="ai-tool">
            <span className="ellipsis">{x.paths[0] ? <Reveal path={x.paths[0]}>{x.name}</Reveal> : x.name}</span>
            <span className="ai-bar"><span style={{ width: `${Math.max(2, (x.sizeBytes / biggest) * 100)}%` }} /></span>
            <span className="size">{bytes(x.sizeBytes)}</span>
          </div>
        ))}
      </div>

      <h3>{t().aiFreeable}</h3>
      {rows.length === 0 && <p className="muted small">{t().aiNothingToFree}</p>}
      {rows.map((r) => (
        <div key={r.key} className="pantry-row">
          <div className="ellipsis">
            <strong><Reveal path={r.path}>{r.title}</Reveal></strong>
            {r.caution && <span className="tag-caution">{t().aiCaution}</span>}
            <div className="muted small ellipsis" title={r.detail}>{r.detail}</div>
          </div>
          <span className="size">{bytes(r.size)}</span>
          <button className="secondary" disabled={busy.has(r.key)} onClick={() => free(r)}>{t().remove}</button>
        </div>
      ))}

      {ai.conversations.length > 0 && (
        <>
          <h3>{t().aiConversations}</h3>
          <p className="muted small">{t().aiConvNever}</p>
          {ai.conversations.map((c) => (
            <div key={c.path} className="pantry-row ai-readonly">
              <div className="ellipsis">
                <strong><Reveal path={c.path}>{c.tool}</Reveal></strong>
                <div className="muted small">
                  {c.sessions !== null && c.keepDays !== null && c.older !== null ? t().aiConvSessions(c.sessions, c.older, c.keepDays) : t().aiConvSizeOnly}
                </div>
              </div>
              <span className="size">{bytes(c.sizeBytes)}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
