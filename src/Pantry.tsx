import type { DockerPantryItem, Finding, ToolchainItem } from "./api";
import { bytes } from "./format";
import { t } from "./i18n";
import { Reveal } from "./Reveal";

interface Props {
  caches: Finding[];
  docker: DockerPantryItem[];
  toolchains: ToolchainItem[];
  onEmpty: (path: string) => void;
  onEmptyDocker: (id: string) => void;
  onRemoveToolchain: (id: string) => void;
}

interface Row {
  key: string;
  /** Where it is on disk, if it is a folder. */
  path?: string;
  title: string;
  detail: string;
  size: number;
  action: string;
  onClick: () => void;
}

function toolchainText(x: ToolchainItem): { title: string; detail: string } {
  switch (x.kind) {
    case "node-version":
      return { title: t().nodeVersion(x.label, x.manager), detail: t().nodeVersionHint };
    case "python-version":
      return { title: t().pythonVersion(x.label, x.manager), detail: t().pythonVersionHint };
    case "rust-toolchain":
      return { title: t().rustToolchain(x.label), detail: t().rustToolchainHint };
    case "unavailable-simulators":
      return { title: t().unavailableSims(x.count), detail: t().unavailableSimsHint };
    case "simulator-runtime":
      return { title: t().oldRuntime(x.label), detail: t().oldRuntimeHint };
    case "android-image":
      return { title: t().androidImage(x.label), detail: t().androidImageHint };
  }
}

/** Everything shared by all projects that can be freed, biggest first. */
export function Pantry({ caches, docker, toolchains, onEmpty, onEmptyDocker, onRemoveToolchain }: Props) {
  const rows: Row[] = [
    ...docker.map((d) => ({
      key: d.id,
      title: d.id === "build-cache" ? t().dockerBuildCache : t().dockerUnused,
      detail: d.id === "unused-images" ? t().dockerUnusedHint : "",
      size: d.reclaimableBytes,
      action: t().empty,
      onClick: () => onEmptyDocker(d.id),
    })),
    ...toolchains.map((x) => ({
      key: x.id,
      path: x.id.startsWith("node:") || x.id.startsWith("python:") || x.id.startsWith("android:") ? x.id.slice(x.id.indexOf(":") + 1) : undefined,
      ...toolchainText(x),
      size: x.sizeBytes,
      action: t().remove,
      onClick: () => onRemoveToolchain(x.id),
    })),
    ...caches.map((c) => ({
      key: c.path,
      path: c.path,
      title: c.ruleName,
      detail: c.path,
      size: c.sizeBytes,
      action: t().empty,
      onClick: () => onEmpty(c.path),
    })),
  ].sort((a, b) => b.size - a.size);

  if (!rows.length) return <p className="muted empty-state">{t().pantryEmpty}</p>;
  return (
    <div className="pantry">
      <p className="muted small">{t().pantryIntro}</p>
      {rows.map((r) => (
        <div key={r.key} className="pantry-row">
          <div className="ellipsis">
            <strong>{r.path ? <Reveal path={r.path}>{r.title}</Reveal> : r.title}</strong>
            {r.detail && <div className="muted small ellipsis">{r.detail}</div>}
          </div>
          <span className="size">{bytes(r.size)}</span>
          <button className="secondary" onClick={r.onClick}>{r.action}</button>
        </div>
      ))}
    </div>
  );
}
