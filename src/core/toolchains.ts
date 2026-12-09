/**
 * Toolchains nobody uses any more: Node, Python and Rust versions installed by a version manager
 * that no project asks for, iOS simulators whose runtime is gone, simulator runtimes older than the newest one of
 * their platform, and Android emulator images that no emulator uses.
 */
import { path, type Sys, toPosix } from "./sys";

export interface ToolchainItem {
  /** `node:<folder>`, `python:<folder>`, `rust:<toolchain>`, `simulators:unavailable`, `runtime:<identifier>` or `android:<folder>`. */
  id: string;
  kind: "node-version" | "python-version" | "rust-toolchain" | "unavailable-simulators" | "simulator-runtime" | "android-image";
  /** "v16.20.2", the number of simulators, "iOS 17.5", "Android 34 · google_apis · arm64-v8a". */
  label: string;
  /** nvm, fnm, Volta, pyenv, uv, rustup, or Xcode. */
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
    // Windows
    { manager: "nvm-windows", dir: path.join(h, "AppData/Roaming/nvm") },
    { manager: "fnm", dir: path.join(h, "AppData/Roaming/fnm/node-versions") },
    { manager: "Volta", dir: path.join(h, "AppData/Local/Volta/tools/image/node") },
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

type Tool = "node" | "python" | "rust";
const OWN_FILES: Record<Tool, string[]> = {
  node: [".nvmrc", ".node-version"],
  python: [".python-version"],
  rust: ["rust-toolchain", "rust-toolchain.toml"],
};
const ASDF_NAMES: Record<Tool, string[]> = { node: ["nodejs", "node"], python: ["python"], rust: ["rust"] };

/**
 * The versions of `tool` that these files ask for. `.python-version` can list several, one per line;
 * `rust-toolchain.toml` says `channel = "1.75"`; `.tool-versions` (asdf, mise) has `python 3.11.4 3.12.1`.
 */
export function specsIn(tool: Tool, file: string, text: string): string[] {
  const name = path.name(file);
  if (name === ".tool-versions") {
    return text.split("\n").flatMap((line) => {
      const [k, ...vs] = line.trim().split(/\s+/);
      return ASDF_NAMES[tool].includes(k ?? "") ? vs : [];
    });
  }
  if (!OWN_FILES[tool].includes(name)) return [];
  if (name === "rust-toolchain.toml") {
    const m = text.match(/channel\s*=\s*["']([^"']+)["']/);
    return m ? [m[1]] : [];
  }
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  return tool === "python" ? lines : lines.slice(0, 1);
}

async function specs(sys: Sys, tool: Tool, files: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) {
    const t = await sys.readText(f);
    if (t) out.push(...specsIn(tool, f, t));
  }
  return out;
}

/** What the shell, nvm's default alias and the projects ask for. */
async function nodeSpecs(sys: Sys, specFiles: string[]): Promise<string[]> {
  const asked = await specs(sys, "node", specFiles);
  const alias = await sys.readText(path.join(sys.home, ".nvm/alias/default"));
  if (alias) asked.push(alias.split("\n")[0]);
  const current = await sys.run("node --version");
  if (current.ok) asked.push(current.output.trim().split("\n").pop() ?? "");
  return asked;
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

export interface SimRuntime {
  identifier: string;
  version: string;
  platformIdentifier: string;
  sizeBytes?: number;
  deletable?: boolean;
  kind?: string;
  /** ISO date. Absent when never used. */
  lastUsedAt?: string;
}

/** A runtime used more recently than this is kept, even if it is old: it is still tested on. */
export const RUNTIME_IDLE_DAYS = 90;

const PLATFORMS: Record<string, string> = {
  "com.apple.platform.iphonesimulator": "iOS",
  "com.apple.platform.watchsimulator": "watchOS",
  "com.apple.platform.appletvsimulator": "tvOS",
  "com.apple.platform.xrsimulator": "visionOS",
};

/**
 * `xcrun simctl runtime list -j` → the runtimes that are older than the newest version of their
 * platform, unused for RUNTIME_IDLE_DAYS, and that simctl says it can delete.
 */
export function oldSimulatorRuntimes(json: string, nowSecs = Date.now() / 1000): SimRuntime[] {
  let all: SimRuntime[];
  try {
    all = Object.values(JSON.parse(json) as Record<string, SimRuntime>);
  } catch {
    return [];
  }
  const v = (r: SimRuntime) => parseVersion(r.version) ?? ([0, 0, 0] as Version);
  const newest = new Map<string, Version>();
  for (const r of all) {
    const cur = newest.get(r.platformIdentifier);
    if (!cur || cmp(v(r), cur) > 0) newest.set(r.platformIdentifier, v(r));
  }
  const idle = (r: SimRuntime) => {
    const used = r.lastUsedAt ? Date.parse(r.lastUsedAt) / 1000 : NaN;
    return Number.isNaN(used) || nowSecs - used > RUNTIME_IDLE_DAYS * 86_400;
  };
  return all.filter((r) => r.deletable !== false && cmp(v(r), newest.get(r.platformIdentifier)!) < 0 && idle(r));
}

export async function simulatorRuntimes(sys: Sys): Promise<ToolchainItem[]> {
  if (sys.os !== "macos") return [];
  const out = await sys.run("xcrun simctl runtime list -j");
  if (!out.ok) return [];
  return oldSimulatorRuntimes(out.output).map((r) => ({
    id: `runtime:${r.identifier}`,
    kind: "simulator-runtime" as const,
    label: `${PLATFORMS[r.platformIdentifier] ?? r.platformIdentifier} ${r.version}`,
    manager: "Xcode",
    sizeBytes: r.sizeBytes ?? 0,
    count: 1,
  }));
}

/** Where the Android SDK usually lives. $ANDROID_HOME is asked to the login shell. */
async function androidSdks(sys: Sys): Promise<string[]> {
  const env = await sys.run(
    sys.os === "windows" ? "if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }" : 'printf %s "${ANDROID_HOME:-$ANDROID_SDK_ROOT}"',
  );
  const dirs = [
    env.ok ? toPosix(env.output.trim()) : "",
    path.join(sys.home, "Library/Android/sdk"),
    path.join(sys.home, "Android/Sdk"),
    path.join(sys.home, "AppData/Local/Android/Sdk"),
  ];
  return [...new Set(dirs.filter(Boolean))];
}

/** `image.sysdir.1=system-images/android-34/google_apis/arm64-v8a/` → that relative folder. */
export function avdImage(configIni: string): string | null {
  const m = configIni.match(/^image\.sysdir\.1\s*=\s*(.+)$/m);
  return m ? m[1].trim().replace(/\/+$/, "") : null;
}

/** Android system images (emulator disks, 1 to 4 GB each) that no emulator (AVD) uses. */
export async function unusedAndroidImages(sys: Sys): Promise<ToolchainItem[]> {
  // Images in use, from every emulator's config.ini.
  const avdDir = path.join(sys.home, ".android/avd");
  const [avds] = await sys.list([avdDir]);
  const used = new Set<string>();
  for (const a of (avds ?? []).filter((e) => e.kind === "dir" && e.name.endsWith(".avd"))) {
    const img = avdImage((await sys.readText(path.join(avdDir, a.name, "config.ini"))) ?? "");
    if (img) used.add(img);
  }
  const items: ToolchainItem[] = [];
  for (const sdk of await androidSdks(sys)) {
    // system-images/<api>/<tag>/<abi>
    const base = path.join(sdk, "system-images");
    let level = [base];
    for (let depth = 0; depth < 3; depth++) {
      const l = await sys.list(level);
      level = level.flatMap((d, i) => (l[i] ?? []).filter((e) => e.kind === "dir").map((e) => path.join(d, e.name)));
    }
    const unused = level.filter((d) => !used.has(path.relative(sdk, d)));
    const sizes = await sys.dirSize(unused);
    unused.forEach((d, i) => {
      const [api, tag, abi] = path.relative(base, d).split("/");
      items.push({
        id: `android:${d}`,
        kind: "android-image",
        label: `Android ${api.replace(/^android-/, "")} · ${tag} · ${abi}`,
        manager: "Android SDK",
        sizeBytes: sizes[i],
        count: 1,
      });
    });
  }
  return items.filter((i) => i.sizeBytes > 0);
}

/** Where pyenv and uv keep one folder per Python version. */
export function pythonVersionDirs(sys: Sys): { manager: string; dir: string }[] {
  const h = sys.home;
  return [
    { manager: "pyenv", dir: path.join(h, ".pyenv/versions") },
    { manager: "uv", dir: path.join(h, ".local/share/uv/python") },
    { manager: "uv", dir: path.join(h, "Library/Application Support/uv/python") },
    // Windows
    { manager: "pyenv-win", dir: path.join(h, ".pyenv/pyenv-win/versions") },
    { manager: "uv", dir: path.join(h, "AppData/Roaming/uv/python") },
  ];
}

/** "3.11.4", or uv's "cpython-3.12.4-macos-aarch64-none" → "3.12.4". Not PyPy, conda or other flavours. */
export function pythonVersionOf(folder: string): string | null {
  const m = folder.match(/^(?:cpython-)?(\d+\.\d+\.\d+)(?:$|-)/);
  return m ? m[1] : null;
}

/**
 * Python versions installed by pyenv or uv that nothing uses: no project asks for them
 * (`.python-version`, `.tool-versions`), pyenv's global version doesn't name them, and no virtualenv
 * on disk was built on them (`home =` in its `pyvenv.cfg`). The newest one is always kept.
 */
export async function unusedPythonVersions(sys: Sys, specFiles: string[], venvHomes: string[]): Promise<ToolchainItem[]> {
  const roots = pythonVersionDirs(sys);
  const listings = await sys.list(roots.map((r) => r.dir));
  const installed = roots.flatMap((r, i) =>
    (listings[i] ?? [])
      .filter((e) => e.kind === "dir" && pythonVersionOf(e.name))
      .map((e) => ({ ...r, name: e.name, version: pythonVersionOf(e.name)!, full: path.join(r.dir, e.name) })),
  );
  if (installed.length < 2) return [];
  const asked = await specs(sys, "python", specFiles);
  const global = await sys.readText(path.join(sys.home, ".pyenv/version"));
  if (global) asked.push(...global.split("\n").map((l) => l.trim()).filter(Boolean));
  const keep = versionsInUse(installed.map((v) => v.version), asked);
  const unused = installed.filter(
    (v) => !keep.has(v.version) && !venvHomes.some((h) => h === v.full || h.startsWith(v.full + "/")),
  );
  const sizes = await sys.dirSize(unused.map((v) => v.full));
  return unused
    .map((v, i) => ({
      id: `python:${v.full}`,
      kind: "python-version" as const,
      label: v.version,
      manager: v.manager,
      sizeBytes: sizes[i],
      count: 1,
    }))
    .filter((v) => v.sizeBytes > 0);
}

/** `channel` rustup names that always follow the latest release: never removed. */
const RUST_CHANNEL = /^(stable|beta|nightly)-(?!\d{4}-\d{2}-\d{2})/;

/**
 * Pinned Rust toolchains (`1.75.0-…`, `nightly-2024-01-01-…`) that no project's `rust-toolchain`
 * asks for and that are not rustup's default. Channel toolchains (`stable-…`) are always kept.
 */
export function unusedRustToolchains(installed: string[], asked: string[], defaultToolchain: string | null): string[] {
  return installed.filter((name) => {
    if (RUST_CHANNEL.test(name) || !name.includes("-")) return false;
    if (defaultToolchain && name.startsWith(defaultToolchain)) return false;
    return !asked.some((spec) => name === spec || name.startsWith(spec + "-") || name.startsWith(spec + "."));
  });
}

export async function rustToolchains(sys: Sys, specFiles: string[]): Promise<ToolchainItem[]> {
  const dir = path.join(sys.home, ".rustup/toolchains");
  const [entries] = await sys.list([dir]);
  const installed = (entries ?? []).filter((e) => e.kind === "dir").map((e) => e.name);
  if (installed.length < 2) return [];
  const settings = await sys.readText(path.join(sys.home, ".rustup/settings.toml"));
  const def = settings?.match(/default_toolchain\s*=\s*["']([^"']+)["']/)?.[1] ?? null;
  const unused = unusedRustToolchains(installed, await specs(sys, "rust", specFiles), def);
  const sizes = await sys.dirSize(unused.map((n) => path.join(dir, n)));
  return unused
    .map((name, i) => ({
      id: `rust:${name}`,
      kind: "rust-toolchain" as const,
      label: name,
      manager: "rustup",
      sizeBytes: sizes[i],
      count: 1,
    }))
    .filter((v) => v.sizeBytes > 0);
}

export async function toolchains(sys: Sys, specFiles: string[], venvHomes: string[] = []): Promise<ToolchainItem[]> {
  const all = [
    ...(await unusedNodeVersions(sys, specFiles)),
    ...(await unusedPythonVersions(sys, specFiles, venvHomes)),
    ...(await rustToolchains(sys, specFiles)),
    ...(await unavailableSimulators(sys)),
    ...(await simulatorRuntimes(sys)),
    ...(await unusedAndroidImages(sys)),
  ];
  return all.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

/**
 * Remove a toolchain item. A Node version must still be a folder right inside a known version
 * manager folder, and still unused.
 */
export async function removeToolchain(sys: Sys, id: string, permanent: boolean, specFiles: string[], venvHomes: string[] = []): Promise<void> {
  if (id.startsWith("python:")) {
    if (!(await unusedPythonVersions(sys, specFiles, venvHomes)).some((v) => v.id === id)) throw new Error("this Python version is in use, or gone");
    await sys.remove(id.slice(7), permanent);
    return;
  }
  if (id.startsWith("rust:")) {
    const name = id.slice(5);
    if (!(await rustToolchains(sys, specFiles)).some((v) => v.id === id)) throw new Error("this Rust toolchain is in use, or gone");
    const r = await sys.run(`rustup toolchain uninstall '${name.replace(/'/g, "")}'`);
    if (!r.ok) throw new Error("`rustup toolchain uninstall` failed");
    return;
  }
  if (id === "simulators:unavailable") {
    const r = await sys.run("xcrun simctl delete unavailable");
    if (!r.ok) throw new Error("`xcrun simctl delete unavailable` failed");
    return;
  }
  if (id.startsWith("runtime:")) {
    const runtime = id.slice(8);
    if (!(await simulatorRuntimes(sys)).some((r) => r.id === id)) throw new Error("this runtime is the newest of its platform, or gone");
    const r = await sys.run(`xcrun simctl runtime delete '${runtime.replace(/'/g, "")}'`);
    if (!r.ok) throw new Error("`xcrun simctl runtime delete` failed");
    return;
  }
  if (id.startsWith("android:")) {
    if (!(await unusedAndroidImages(sys)).some((i) => i.id === id)) throw new Error("this Android image is used by an emulator, or gone");
    await sys.remove(id.slice(8), permanent);
    return;
  }
  const dir = id.startsWith("node:") ? id.slice(5) : "";
  if (!nodeVersionDirs(sys).some((r) => path.parent(dir) === r.dir)) throw new Error("not a Node version folder");
  const still = await unusedNodeVersions(sys, specFiles);
  if (!still.some((v) => v.id === id)) throw new Error("this Node version is in use");
  await sys.remove(dir, permanent);
}
