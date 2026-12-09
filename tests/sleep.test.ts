import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Engine } from "../src/core/engine";
import { groupProjects } from "../src/core/projects";
import { scanProjects } from "../src/core/scan";
import { Burrow, canUndo, purgeTrash, sleep, undoUntil, wake, wakePlan } from "../src/core/sleep";
import { sandbox, touch } from "./helpers";

test("groups a monorepo under its git root and plans one install", async () => {
  const { root, sys } = sandbox();
  const repo = join(root, "mono");
  mkdirSync(join(repo, ".git"), { recursive: true });
  touch(join(repo, "package.json"), 10);
  touch(join(repo, "pnpm-lock.yaml"), 10);
  touch(join(repo, "node_modules/a.js"), 10_000);
  touch(join(repo, "apps/web/package.json"), 10);
  touch(join(repo, "apps/web/node_modules/b.js"), 10_000);
  touch(join(repo, "apps/web/.next/cache/x"), 10_000);

  const report = await scanProjects(sys, root);
  const projects = await groupProjects(sys, report.findings, root);
  expect(projects).toHaveLength(1);
  expect(projects[0].root).toBe(repo);
  expect(projects[0].isGit).toBe(true);
  expect(projects[0].findings).toHaveLength(3);
  // One pnpm install at the root; .next rebuilds itself.
  expect(await wakePlan(sys, projects[0])).toEqual([{ cwd: repo, run: "pnpm install" }]);
});

test("sleep then wake round trip", async () => {
  const { root, sys } = sandbox();
  const proj = join(root, "app");
  touch(join(proj, "package.json"), 10);
  touch(join(proj, "node_modules/x.js"), 10_000);

  const [project] = await groupProjects(sys, (await scanProjects(sys, root)).findings, root);
  const store = join(root, "data/burrow.toml");
  const record = await sleep(sys, await Burrow.open(sys, store), project, true);
  expect(existsSync(join(proj, "node_modules"))).toBe(false);
  expect(record.freedBytes).toBeGreaterThan(0);
  expect(record.items).toEqual([{ kind: "node_modules", label: "node_modules", sizeBytes: record.freedBytes }]);
  expect(record.wake[0].run).toBe("npm install");

  // Survives a restart.
  const burrow = await Burrow.open(sys, store);
  expect(burrow.get(proj)?.items).toHaveLength(1);

  // Swap the real command for one that works offline, then wake.
  burrow.records[0].wake[0].run = "mkdir node_modules && echo awake";
  const lines: string[] = [];
  await wake(sys, burrow, proj, (l) => lines.push(l));
  expect(existsSync(join(proj, "node_modules"))).toBe(true);
  expect(lines).toContain("awake");
  expect((await Burrow.open(sys, store)).get(proj)).toBeUndefined();
});

test("a failed wake keeps the project asleep", async () => {
  const { root, sys } = sandbox();
  const burrow = await Burrow.open(sys, join(root, "burrow.toml"));
  burrow.records.push({
    project: root, name: "x", ecosystems: [], sleptAt: 0, freedBytes: 1, removed: [],
    wake: [{ cwd: root, run: "exit 3" }], items: [], trashed: [],
  });
  await expect(wake(sys, burrow, root, () => {})).rejects.toThrow(/failed/);
  expect(burrow.get(root)).toBeDefined();
});

test("a worktree says which repository it belongs to", async () => {
  const { root, sys } = sandbox();
  const repo = join(root, "big-repo");
  mkdirSync(join(repo, ".git/worktrees/agent-1"), { recursive: true });
  const wt = join(repo, ".claude/worktrees/agent-1");
  mkdirSync(wt, { recursive: true });
  writeFileSync(join(wt, ".git"), `gitdir: ${join(repo, ".git/worktrees/agent-1")}\n`);
  touch(join(wt, "package.json"), 10);
  touch(join(wt, "node_modules/x.js"), 10_000);

  const projects = await groupProjects(sys, (await scanProjects(sys, wt)).findings, wt);
  expect(projects[0].root).toBe(wt);
  expect(projects[0].worktreeOf).toBe("big-repo");
});

test("a burrow written by the Rust version (dortoir.toml) is migrated and read", async () => {
  const { root, sys } = sandbox();
  writeFileSync(join(root, "x"), "");
  mkdirSync(sys.dataDir, { recursive: true });
  writeFileSync(
    join(sys.dataDir, "dortoir.toml"),
    `[[sleeping]]\nproject = "${root}"\nname = "x"\necosystems = ["JavaScript"]\nsleptAt = 1700000000\nfreedBytes = 1234\nremoved = ["${root}/node_modules"]\n\n[[sleeping.wake]]\ncwd = "${root}"\nrun = "npm install"\n`,
  );
  const burrow = await new Engine(sys).burrow();
  expect(existsSync(join(sys.dataDir, "burrow.toml"))).toBe(true);
  expect(burrow.records[0]).toMatchObject({ name: "x", freedBytes: 1234, items: [], wake: [{ run: "npm install" }] });
});

test("a dry run lists what would go and removes nothing", async () => {
  const { root, sys } = sandbox();
  const proj = join(root, "app");
  touch(join(proj, "package.json"), 10);
  touch(join(proj, "pnpm-lock.yaml"), 10);
  touch(join(proj, "node_modules/x.js"), 10_000);
  touch(join(proj, ".next/cache/y"), 5_000);

  const plan = await new Engine(sys).planSleep(proj);
  expect(plan.folders.map((f) => [f.label, f.ok])).toEqual(expect.arrayContaining([["node_modules", true], [".next", true]]));
  expect(plan.totalBytes).toBeGreaterThan(0);
  expect(plan.wake).toEqual([{ cwd: proj, run: "pnpm install" }]);
  expect(existsSync(join(proj, "node_modules/x.js"))).toBe(true);
  expect(existsSync(join(proj, ".next"))).toBe(true);
});

test("a sleep to the Trash can be undone: the folders come back, nothing reinstalled", async () => {
  const { root, sys } = sandbox();
  const proj = join(root, "dev/app");
  touch(join(proj, "package.json"), 10);
  touch(join(proj, "node_modules/x.js"), 10_000);
  const engine = new Engine({ ...sys, run: async () => ({ ok: true, output: "" }) });
  await engine.overview([join(root, "dev")]);

  const rec = await engine.sleepProject(proj, false);
  expect(existsSync(join(proj, "node_modules"))).toBe(false);
  expect(rec.trashed).toHaveLength(1);

  await engine.undoSleep(proj);
  expect(existsSync(join(proj, "node_modules/x.js"))).toBe(true);
  expect((await engine.burrow()).get(proj)).toBeUndefined();
  expect((await engine.historySummary()).events[0]).toMatchObject({ kind: "wake", name: "app" });
});

test("undo refuses a sleep deleted for good, and keeps what could not come back", async () => {
  const { root, sys } = sandbox();
  const proj = join(root, "dev/app");
  touch(join(proj, "package.json"), 10);
  touch(join(proj, "node_modules/x.js"), 10_000);
  touch(join(proj, ".next/cache/y"), 10_000);
  const engine = new Engine({ ...sys, run: async () => ({ ok: true, output: "" }) });
  await engine.overview([join(root, "dev")]);

  await engine.sleepProject(proj, false);
  // Something new sits where node_modules was: that one stays in the Trash.
  touch(join(proj, "node_modules/new.js"), 10);
  await expect(engine.undoSleep(proj)).rejects.toThrow(/already exists/);
  expect(existsSync(join(proj, ".next/cache/y"))).toBe(true);
  const left = (await engine.burrow()).get(proj)!;
  expect(left.trashed.map((t) => t.path)).toEqual([join(proj, "node_modules")]);

  const other = join(root, "dev/other");
  touch(join(other, "package.json"), 10);
  touch(join(other, "node_modules/z.js"), 10_000);
  await engine.overview([join(root, "dev")]);
  await engine.sleepProject(other, true);
  await expect(engine.undoSleep(other)).rejects.toThrow(/can't be undone/);
});

test("the Trash is emptied of Marmotte's folders after N days, and only of those", async () => {
  const { root, sys } = sandbox();
  const proj = join(root, "dev/app");
  touch(join(proj, "package.json"), 10);
  touch(join(proj, "node_modules/x.js"), 10_000);
  const engine = new Engine({ ...sys, run: async () => ({ ok: true, output: "" }) });
  await engine.overview([join(root, "dev")]);

  const rec = await engine.sleepProject(proj, false);
  const ticket = rec.trashed[0].ticket;
  const until = undoUntil(rec, 30)!;
  expect(until).toBe(rec.trashed[0].at! + 30 * 86400);
  expect(undoUntil(rec, 0)).toBeNull();
  expect(existsSync(ticket)).toBe(true);

  const burrow = await engine.burrow();
  // Too soon, or "never": nothing goes.
  expect(await purgeTrash(sys, burrow, 30, until - 60)).toBe(0);
  expect(await purgeTrash(sys, burrow, 0, until + 1e9)).toBe(0);
  expect(existsSync(ticket)).toBe(true);

  expect(await purgeTrash(sys, burrow, 30, until)).toBe(1);
  expect(existsSync(ticket)).toBe(false);
  const left = (await engine.burrow()).get(proj)!;
  expect(left.trashed).toEqual([]);
  expect(canUndo(left)).toBe(false); // Still asleep, can still be woken up.
});
