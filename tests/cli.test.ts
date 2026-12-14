import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { run, type Io } from "../cli/src/main";
import { idle } from "../cli/src/show";
import { linuxTrash, macTrash } from "../cli/src/trash";
import { appDataDir } from "../cli/src/node-sys";
import { sandbox, touch } from "./helpers";

/** A project idle for a year: a lockfile, and a node_modules that can go. */
function oldProject(dir: string) {
  writeFileSync(join(dir, "package.json"), "{}");
  writeFileSync(join(dir, "pnpm-lock.yaml"), "");
  touch(join(dir, "node_modules/left-pad/index.js"), 300_000);
  const yearAgo = Date.now() / 1000 - 400 * 86_400;
  utimesSync(dir, yearAgo, yearAgo);
}

function io(answer = false, tty = false) {
  const res = { out: "", err: "", asked: [] as string[] };
  const fake: Io = {
    out: (t) => void (res.out += t),
    err: (t) => void (res.err += t),
    confirm: async (q) => (res.asked.push(q), answer),
    tty,
    cwd: "/",
  };
  return { io: fake, res };
}

test("scan lists the idle project, as text and as JSON", async () => {
  const { root, sys } = sandbox();
  const dev = join(root, "dev");
  mkdirSync(join(dev, "old-app"), { recursive: true });
  oldProject(join(dev, "old-app"));

  const text = io();
  expect(await run([dev], sys, text.io)).toBe(0);
  expect(text.res.out).toContain("old-app");
  expect(text.res.out).toContain("pnpm install");

  const asJson = io();
  expect(await run(["scan", dev, "--json"], sys, asJson.io)).toBe(0);
  const parsed = JSON.parse(asJson.res.out);
  expect(parsed.projects.map((p: { name: string }) => p.name)).toEqual(["old-app"]);
  expect(parsed.months).toBe(3);
});

test("a project without a date is never idle, as in the app", () => {
  const p = { totalBytes: 10, lastActivity: null } as Parameters<typeof idle>[0][number];
  expect(idle([p], 1)).toEqual([]);
});

test("sleep asks first: without a terminal and without --yes, nothing goes", async () => {
  const { root, sys } = sandbox();
  const app = join(root, "dev/old-app");
  mkdirSync(app, { recursive: true });
  oldProject(app);

  const { io: noTty, res } = io();
  expect(await run(["sleep", app], sys, noTty)).toBe(2);
  expect(res.err).toContain("--yes");
  expect(existsSync(join(app, "node_modules"))).toBe(true);

  const { io: saidNo, res: r2 } = io(false, true);
  expect(await run(["sleep", app], sys, saidNo)).toBe(0);
  expect(r2.asked[0]).toMatch(/^Put old-app to sleep\?/);
  expect(existsSync(join(app, "node_modules"))).toBe(true);
});

test("sleep --yes, then asleep, then undo puts the folder back", async () => {
  const { root, sys } = sandbox();
  const app = join(root, "dev/old-app");
  mkdirSync(app, { recursive: true });
  oldProject(app);

  expect(await run(["sleep", app, "--yes"], sys, io().io)).toBe(0);
  expect(existsSync(join(app, "node_modules"))).toBe(false);

  const listed = io();
  await run(["asleep", "--json"], sys, listed.io);
  expect(JSON.parse(listed.res.out)[0].name).toBe("old-app");

  expect(await run(["undo", "old-app"], sys, io().io)).toBe(0);
  expect(existsSync(join(app, "node_modules/left-pad/index.js"))).toBe(true);

  const unknown = io();
  expect(await run(["wake", "nope"], sys, unknown.io)).toBe(2);
  expect(unknown.res.err).toContain("not asleep");
});

test("clean only removes a path a recipe names", async () => {
  const { root, sys } = sandbox();
  touch(join(root, "home/.ollama/models/blobs/a"), 2_000_000);
  touch(join(root, "home/.ollama/id_ed25519"), 10);

  const refused = io();
  expect(await run(["clean", join(root, "home/.ollama"), "--yes"], sys, refused.io)).toBe(1);
  expect(existsSync(join(root, "home/.ollama/id_ed25519"))).toBe(true);

  expect(await run(["clean", join(root, "home/.ollama/models"), "--yes"], sys, io().io)).toBe(0);
  expect(existsSync(join(root, "home/.ollama/models"))).toBe(false);
});

test("wrong usage exits with 2 and says why", async () => {
  const { sys } = sandbox();
  const bad = io();
  expect(await run(["--months", "x"], sys, bad.io)).toBe(2);
  expect(await run(["--nope"], sys, io().io)).toBe(2);
  expect(await run(["ai", "nope"], sys, io().io)).toBe(2);
  const help = io();
  expect(await run(["--help"], sys, help.io)).toBe(0);
  expect(help.res.out).toContain("marmotte-cli ai prune");
});

test("the CLI reads and writes the app's own data folder", () => {
  expect(appDataDir("macos", "/Users/me")).toBe("/Users/me/Library/Application Support/fr.paulemile.marmotte");
  expect(appDataDir("linux", "/home/me", {})).toBe("/home/me/.local/share/fr.paulemile.marmotte");
  expect(appDataDir("windows", "C:/Users/me", { APPDATA: "C:\\Users\\me\\AppData\\Roaming" })).toBe("C:/Users/me/AppData/Roaming/fr.paulemile.marmotte");
});

test("Linux Trash: a .trashinfo ticket, put back, purged", async () => {
  const root = mkdtempSync(join(tmpdir(), "marmotte-trash-"));
  const bin = linuxTrash(join(root, "home"), { XDG_DATA_HOME: join(root, "share") });
  touch(join(root, "app/node_modules/a"), 10);
  touch(join(root, "other/node_modules/a"), 10);

  const t1 = await bin.trash(join(root, "app/node_modules"));
  const t2 = await bin.trash(join(root, "other/node_modules"));
  expect(t1).toBe(join(root, "share/Trash/info/node_modules.trashinfo"));
  expect(t2).toBe(join(root, "share/Trash/info/node_modules 2.trashinfo"));
  expect(readFileSync(t1!, "utf8")).toContain(`Path=${join(root, "app/node_modules")}`);

  await bin.restore(t1!, join(root, "app/node_modules"));
  expect(existsSync(join(root, "app/node_modules/a"))).toBe(true);
  expect(existsSync(t1!)).toBe(false);

  await bin.purge(t2!);
  expect(existsSync(join(root, "share/Trash/files/node_modules 2"))).toBe(false);
  await expect(bin.purge(join(root, "app/node_modules"))).rejects.toThrow("not in the Trash");
  expect(existsSync(join(root, "app/node_modules/a"))).toBe(true);
});

test("macOS Trash: a damaged ticket never deletes outside the Trash", async () => {
  const root = mkdtempSync(join(tmpdir(), "marmotte-trash-"));
  touch(join(root, "keep/a"), 10);
  await expect(macTrash(root).purge(join(root, "keep"))).rejects.toThrow("not in the Trash");
  expect(existsSync(join(root, "keep/a"))).toBe(true);
});
