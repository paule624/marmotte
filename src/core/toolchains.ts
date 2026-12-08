/**
 * Toolchains nobody uses any more: Node versions installed by a version manager that no project
 * asks for, and iOS simulators whose runtime is gone.
 */
import { path, type Sys } from "./sys";

export interface ToolchainItem {
  /** `node:<folder>` or `simulators:unavailable`. */
  id: string;
  kind: "node-version" | "unavailable-simulators";
  /** "v16.20.2" or the number of simulators. */
  label: string;
  /** nvm, fnm, Volta, or Xcode. */
  manager: string;
  sizeBytes: number;
  count: number;
}

/** Where version managers keep one folder per Node version. */
export function nodeVersionDirs(sys: Sys): { manager: string; dir: string }[] {
  const h = sys.home;
  return [
    { manager: "nvm", dir: path.join(h, ".nvm/versions/node") },
    { manager: "fnm", dir: path.join(h, ".local/share/fnm/node-versions") },
    { manager: "fnm", dir: path.join(h, "Library/Application Support/fnm/node-versions") },
    { manager: "Volta", dir: path.join(h, ".volta/tools/image/node") },
  ];
}

type Version = [number, number, number];
const parseVersion = (v: string): Version | null => {
  const m = v.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  return m ? [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] : null;
};
const cmp = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * The installed versions that some spec asks for. A spec is what `.nvmrc` or `.node-version`
 * holds: "18", "v20.11.1", "lts/*", "node"… A numeric spec keeps the newest installed version
 * that matches it; anything else (aliases, lts names) keeps the newest installed version. The
 * newest installed version is always kept.
 */
export function versionsInUse(installed: string[], specs: string[]): Set<string> {
  const parsed = installed
    .map((name) => ({ name, v: parseVersion(name) }))
    .filter((x): x is { name: string; v: Version } => x.v !== null)
    .sort((a, b) => cmp(b.v, a.v));
  const keep = new Set<string>();
  if (parsed.length) keep.add(parsed[0].name);
  for (const raw of specs) {
    const spec = raw.trim().replace(/^v/, "");
    if (!spec) continue;
    if (!/^\d/.test(spec)) continue; // aliases → the newest, already kept
    const parts = spec.split(".");
    const match = parsed.find(({ v }) => parts.every((p, i) => p === "x" || p === "*" || Number(p) === v[i]));
    if (match) keep.add(match.name);
  }
  return keep;
}

/** What the shell, nvm's default alias and the projects ask for. */
async function nodeSpecs(sys: Sys, specFiles: string[]): Promise<string[]> {
  const specs: string[] = [];
  for (const f of [...specFiles, path.join(sys.home, ".nvm/alias/default")]) {
    const t = await sys.readText(f);
    if (t) specs.push(t.split("\n")[0]);
  }
  const current = await sys.run("node --version");
  if (current.ok) specs.push(current.output.trim().split("\n").pop() ?? "");
  return specs;
}

/** Node versions that no project, alias or shell uses. `specFiles`: the .nvmrc/.node-version found by the scan. */
export async function unusedNodeVersions(sys: Sys, specFiles: string[]): Promise<ToolchainItem[]> {
  const roots = nodeVersionDirs(sys);
  const listings = await sys.list(roots.map((r) => r.dir));
  const installed = roots.flatMap((r, i) =>
    (listings[i] ?? []).filter((e) => e.kind === "dir" && parseVersion(e.name)).map((e) => ({ ...r, name: e.name })),
  );
  if (installed.length < 2) return [];
  const keep = versionsInUse(installed.map((v) => v.name), await nodeSpecs(sys, specFiles));
  const unused = installed.filter((v) => !keep.has(v.name));
  const sizes = await sys.dirSize(unused.map((v) => path.join(v.dir, v.name)));
  return unused
    .map((v, i) => ({
      id: `node:${path.join(v.dir, v.name)}`,
      kind: "node-version" as const,
      label: v.name.startsWith("v") ? v.name : `v${v.name}`,
      manager: v.manager,
      sizeBytes: sizes[i],
      count: 1,
    }))
    .filter((v) => v.sizeBytes > 0);
}

interface SimDevice {
  udid: string;
  isAvailable: boolean;
  dataPath?: string;
}

/** `xcrun simctl list devices -j` → the simulators whose runtime is gone. */
export function parseUnavailableSimulators(json: string): SimDevice[] {
  try {
    const doc = JSON.parse(json) as { devices?: Record<string, SimDevice[]> };
    return Object.values(doc.devices ?? {}).flat().filter((d) => d.isAvailable === false);
  } catch {
    return [];
  }
}

export async function unavailableSimulators(sys: Sys): Promise<ToolchainItem[]> {
  if (sys.os !== "macos") return [];
  const out = await sys.run("xcrun simctl list devices -j");
  if (!out.ok) return [];
  const devices = parseUnavailableSimulators(out.output);
  if (!devices.length) return [];
  const dirs = devices.map((d) =>
    d.dataPath ? path.parent(d.dataPath) : path.join(sys.home, "Library/Developer/CoreSimulator/Devices", d.udid),
  );
  const size = (await sys.dirSize(dirs)).reduce((s, n) => s + n, 0);
  return [{ id: "simulators:unavailable", kind: "unavailable-simulators", label: String(devices.length), manager: "Xcode", sizeBytes: size, count: devices.length }];
}

export async function toolchains(sys: Sys, specFiles: string[]): Promise<ToolchainItem[]> {
  const all = [...(await unusedNodeVersions(sys, specFiles)), ...(await unavailableSimulators(sys))];
  return all.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

/**
 * Remove a toolchain item. A Node version must still be a folder right inside a known version
 * manager folder, and still unused.
 */
export async function removeToolchain(sys: Sys, id: string, permanent: boolean, specFiles: string[]): Promise<void> {
  if (id === "simulators:unavailable") {
    const r = await sys.run("xcrun simctl delete unavailable");
    if (!r.ok) throw new Error("`xcrun simctl delete unavailable` failed");
    return;
  }
  const dir = id.startsWith("node:") ? id.slice(5) : "";
  if (!nodeVersionDirs(sys).some((r) => path.parent(dir) === r.dir)) throw new Error("not a Node version folder");
  const still = await unusedNodeVersions(sys, specFiles);
  if (!still.some((v) => v.id === id)) throw new Error("this Node version is in use");
  await sys.remove(dir, permanent);
}
