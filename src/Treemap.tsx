import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Finding } from "./api";
import { bytes, color, shortPath } from "./format";

export type GroupBy = "ecosystem" | "project";

interface Props {
  findings: Finding[];
  root: string;
  groupBy: GroupBy;
  selected: Set<string>;
  focused: string | null;
  onToggle: (path: string) => void;
  onFocus: (path: string) => void;
}

interface Node {
  name: string;
  finding?: Finding;
  children?: Node[];
}

export function Treemap({ findings, root, groupBy, selected, focused, onToggle, onFocus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const leaves = useMemo(() => {
    const groups = new Map<string, Finding[]>();
    for (const f of findings) {
      const key = groupBy === "ecosystem" ? f.ecosystem : f.kind === "cache" ? "Caches globaux" : shortPath(f.project, root);
      groups.set(key, [...(groups.get(key) ?? []), f]);
    }
    const data: Node = {
      name: "root",
      children: [...groups].map(([name, fs]) => ({
        name,
        children: fs.map((f) => ({ name: f.path, finding: f })),
      })),
    };
    const h = hierarchy(data)
      .sum((d) => d.finding?.sizeBytes ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return treemap<Node>()
      .tile(treemapSquarify)
      .size([size.w, size.h])
      .paddingInner(3)
      .paddingTop((d) => (d.depth === 1 ? 20 : 0))
      .round(true)(h);
  }, [findings, root, groupBy, size]);

  return (
    <div className="treemap" ref={ref}>
      {leaves.children?.map((g) => (
        <div
          key={g.data.name}
          className="group-label"
          style={{ left: g.x0, top: g.y0, width: g.x1 - g.x0 }}
          title={g.data.name}
        >
          {g.x1 - g.x0 > 60 && (
            <>
              <span>{g.data.name}</span>
              <span className="muted"> {bytes(g.value ?? 0)}</span>
            </>
          )}
        </div>
      ))}
      {leaves.leaves().map((l) => {
        const f = l.data.finding!;
        const w = l.x1 - l.x0;
        const h = l.y1 - l.y0;
        const isSel = selected.has(f.path);
        return (
          <button
            key={f.path}
            className={`tile ${isSel ? "selected" : ""} ${focused === f.path ? "focused" : ""}`}
            style={{ left: l.x0, top: l.y0, width: w, height: h, background: color(f.ecosystem) }}
            title={`${shortPath(f.path, root)} · ${bytes(f.sizeBytes)}`}
            onClick={(e) => (e.metaKey || e.ctrlKey || e.shiftKey ? onToggle(f.path) : onFocus(f.path))}
            onDoubleClick={() => onToggle(f.path)}
          >
            {w > 70 && h > 34 && (
              <>
                <span className="tile-name">
                  {groupBy === "ecosystem" ? shortPath(f.project, root) : f.ruleName}
                </span>
                <span className="tile-size">{bytes(f.sizeBytes)}</span>
              </>
            )}
            {isSel && <span className="tick">✓</span>}
          </button>
        );
      })}
    </div>
  );
}
