/**
 * Docker images that belong to a project, through Docker Compose.
 *
 * A project has a Docker footprint when it has a compose file at its root and Docker knows
 * images built for that compose project. Putting the project to sleep runs `docker compose down`
 * (containers and networks; volumes are always kept) and removes those images; waking it runs
 * `docker compose build`.
 */
import { path, type Sys } from "./sys";

export const COMPOSE_FILES = ["compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"];

export interface DockerImage {
  id: string;
  name: string;
  sizeBytes: number;
}

export interface DockerFootprint {
  /** The compose project name (`name:` in the file, or the folder name, normalised). */
  composeProject: string;
  /** Where the compose file is: commands run there. */
  dir: string;
  images: DockerImage[];
  totalBytes: number;
}

/** An image as Docker lists it, with the compose label read through `docker image inspect`. */
export interface ListedImage {
  id: string;
  composeLabel: string;
  name: string;
}

/**
 * The compose project name for `dir`, given the text of its compose file: a top-level `name:`
 * wins, else the folder name, lowercased, keeping only `a-z 0-9 _ -` (what Docker Compose does).
 */
export function composeProjectName(dir: string, composeText: string): string | null {
  const declared = composeText
    .split("\n")
    .map((l) => l.match(/^name:(.*)$/)?.[1].trim().replace(/^["']|["']$/g, ""))
    .find((v) => v && !v.includes("${"));
  const name = (declared ?? path.name(dir))
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/^[_-]+/, "");
  return name || null;
}

/** The compose file of `dir` and its project name, if it has one. */
export async function composeProject(sys: Sys, dir: string): Promise<string | null> {
  const stats = await sys.stat(COMPOSE_FILES.map((f) => path.join(dir, f)));
  const i = stats.findIndex((s) => s?.kind === "file");
  if (i < 0) return null;
  return composeProjectName(dir, (await sys.readText(path.join(dir, COMPOSE_FILES[i]))) ?? "");
}

const short = (id: string) => id.replace(/^sha256:/, "").slice(0, 12);

/** Lines of `docker image ls --format '{{.ID}}\t{{.Repository}}:{{.Tag}}'` → [short id, name]. */
export function parseImageList(out: string): [string, string][] {
  return out.split("\n").flatMap((l) => {
    const [id, name] = l.split("\t");
    return name !== undefined && short(id.trim()) ? [[short(id.trim()), name.trim()] as [string, string]] : [];
  });
}

/**
 * Lines of `docker image inspect --format '{{.Id}}\t{{index .Config.Labels "com.docker.compose.project"}}\t{{.Size}}'`
 * → short id → [compose label, size].
 */
export function parseInspect(out: string): Map<string, [string, number]> {
  const m = new Map<string, [string, number]>();
  for (const l of out.split("\n")) {
    const [id, label, size] = l.split("\t");
    if (size === undefined || !/^\d+$/.test(size.trim())) continue;
    m.set(short(id.trim()), [label.trim(), Number(size.trim())]);
  }
  return m;
}

/**
 * Does `image` belong to the compose project `project`? By label first (Compose v2 labels the
 * images it builds), else by name (`<project>-<service>`, or `<project>_<service>` for v1).
 */
export function belongs(image: ListedImage, project: string): boolean {
  if (image.composeLabel && image.composeLabel !== "<no value>") return image.composeLabel === project;
  const repo = image.name.split(":")[0];
  return repo.startsWith(project + "-") || repo.startsWith(project + "_");
}

export function group(
  named: [string, string][],
  images: ListedImage[],
  sizes: Map<string, number>,
): Map<string, DockerFootprint> {
  const out = new Map<string, DockerFootprint>();
  for (const [root, project] of named) {
    const mine = new Map<string, DockerImage>();
    for (const i of images.filter((i) => belongs(i, project))) {
      if (!mine.has(i.id)) mine.set(i.id, { id: i.id, name: i.name, sizeBytes: sizes.get(i.id) ?? 0 });
    }
    if (mine.size === 0) continue;
    const list = [...mine.values()].sort((a, b) => a.id.localeCompare(b.id));
    out.set(root, {
      composeProject: project,
      dir: root,
      images: list,
      totalBytes: list.reduce((s, i) => s + i.sizeBytes, 0),
    });
  }
  return out;
}

/** Docker footprints of the given project roots. Empty if Docker is missing or not running. */
export async function footprints(sys: Sys, roots: string[]): Promise<Map<string, DockerFootprint>> {
  const named: [string, string][] = [];
  for (const r of roots) {
    const n = await composeProject(sys, r);
    if (n) named.push([r, n]);
  }
  if (!named.length) return new Map();
  const list = await sys.run("docker image ls --format '{{.ID}}\t{{.Repository}}:{{.Tag}}'");
  if (!list.ok) return new Map();
  const listed = parseImageList(list.output);
  if (!listed.length) return new Map();
  const ids = [...new Set(listed.map(([id]) => id))];
  const inspect = await sys.run(
    `docker image inspect --format '{{.Id}}\t{{index .Config.Labels "com.docker.compose.project"}}\t{{.Size}}' ${ids.join(" ")}`,
  );
  const inspected = inspect.ok ? parseInspect(inspect.output) : new Map<string, [string, number]>();
  const images = listed.map(([id, name]) => ({ id, name, composeLabel: inspected.get(id)?.[0] ?? "" }));
  const sizes = new Map([...inspected].map(([id, [, size]]) => [id, size]));
  return group(named, images, sizes);
}

/** Stop the project's containers (volumes are kept) and remove its images. */
export async function putToSleep(sys: Sys, f: DockerFootprint): Promise<void> {
  if (!(await sys.run("docker compose down --remove-orphans", f.dir)).ok) {
    throw new Error("`docker compose down` failed");
  }
  if (!(await sys.run(`docker image rm ${f.images.map((i) => i.id).join(" ")}`)).ok) {
    throw new Error("`docker image rm` failed (an image may be used by another container)");
  }
}

/** Something Docker can free on its own, shown in the Pantry. */
export interface DockerPantryItem {
  id: "build-cache" | "unused-images";
  reclaimableBytes: number;
}

/** Reclaimable build cache and unused images, from `docker system df`. */
export async function dockerPantry(sys: Sys): Promise<DockerPantryItem[]> {
  const out = await sys.run("docker system df --format '{{.Type}}\t{{.Reclaimable}}'");
  return out.ok ? parseSystemDf(out.output) : [];
}

export function parseSystemDf(out: string): DockerPantryItem[] {
  return out.split("\n").flatMap((l) => {
    const [kind, reclaimable] = l.split("\t");
    const id = kind?.trim() === "Build Cache" ? "build-cache" : kind?.trim() === "Images" ? "unused-images" : null;
    const bytes = id && reclaimable ? parseHumanSize(reclaimable.trim().split(/\s+/)[0]) : null;
    return id && bytes ? [{ id, reclaimableBytes: bytes } as DockerPantryItem] : [];
  });
}

/** "8.5GB", "568MB", "0B" (Docker uses powers of 1000). */
export function parseHumanSize(s: string): number | null {
  const m = s.match(/^([\d.]+)([a-zA-Z]+)$/);
  if (!m) return null;
  const mult = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 }[m[2].toUpperCase()];
  const n = Number(m[1]);
  return mult === undefined || Number.isNaN(n) ? null : Math.floor(n * mult);
}

/** Empty a Pantry item. Images that a container still uses are never removed by Docker. */
export async function emptyDockerPantry(sys: Sys, id: string): Promise<void> {
  const cmd = { "build-cache": "docker builder prune -f", "unused-images": "docker image prune -a -f" }[id];
  if (!cmd) throw new Error(`unknown Docker item ${id}`);
  if (!(await sys.run(cmd)).ok) throw new Error(`\`${cmd}\` failed`);
}
