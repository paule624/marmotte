import type { DockerPantryItem, Finding } from "./api";
import { bytes } from "./format";
import { t } from "./i18n";

interface Props {
  caches: Finding[];
  docker: DockerPantryItem[];
  onEmpty: (path: string) => void;
  onEmptyDocker: (id: string) => void;
}

export function Pantry({ caches, docker, onEmpty, onEmptyDocker }: Props) {
  if (!caches.length && !docker.length) return <p className="muted empty-state">{t().pantryEmpty}</p>;
  return (
    <div className="pantry">
      <p className="muted small">{t().pantryIntro}</p>
      {[...docker].sort((a, b) => b.reclaimableBytes - a.reclaimableBytes).map((d) => (
        <div key={d.id} className="pantry-row">
          <div className="ellipsis">
            <strong>{d.id === "build-cache" ? t().dockerBuildCache : t().dockerUnused}</strong>
            {d.id === "unused-images" && <div className="muted small">{t().dockerUnusedHint}</div>}
          </div>
          <span className="size">{bytes(d.reclaimableBytes)}</span>
          <button className="secondary" onClick={() => onEmptyDocker(d.id)}>{t().empty}</button>
        </div>
      ))}
      {[...caches].sort((a, b) => b.sizeBytes - a.sizeBytes).map((c) => (
        <div key={c.path} className="pantry-row">
          <div className="ellipsis">
            <strong>{c.ruleName}</strong>
            <div className="muted small ellipsis">{c.path}</div>
          </div>
          <span className="size">{bytes(c.sizeBytes)}</span>
          <button className="secondary" onClick={() => onEmpty(c.path)}>{t().empty}</button>
        </div>
      ))}
    </div>
  );
}
