import { join } from "node:path";
import { expect, test } from "vitest";
import { Engine } from "../src/core/engine";
import { History } from "../src/core/history";
import { sandbox, touch } from "./helpers";

test("the history adds up what was freed, keeps totals when old events drop", async () => {
  const { root, sys } = sandbox();
  const file = join(root, "history.toml");
  const h = await History.open(sys, file);
  const jan = Date.UTC(2026, 0, 15) / 1000;
  const feb = Date.UTC(2026, 1, 15) / 1000;
  await h.add({ at: jan, kind: "sleep", name: "a", bytes: 100 });
  await h.add({ at: feb, kind: "cache", name: "pnpm store", bytes: 50 });
  await h.add({ at: feb, kind: "wake", name: "a", bytes: 100 });

  const s = (await History.open(sys, file)).summary();
  expect(s.freedBytes).toBe(150);
  expect(s.netBytes).toBe(50);
  expect(s.months).toEqual([{ month: "2026-01", freedBytes: 100 }, { month: "2026-02", freedBytes: 50 }]);
  expect(s.events[0].kind).toBe("wake");

  for (let i = 0; i < 510; i++) await h.add({ at: feb, kind: "duplicate", name: `f${i}`, bytes: 1 });
  const big = (await History.open(sys, file)).summary();
  expect(big.events).toHaveLength(500);
  expect(big.freedBytes).toBe(150 + 510);
});

test("putting a project to sleep and waking it are logged", async () => {
  const { root, sys } = sandbox();
  const app = join(root, "dev/app");
  touch(join(app, "package.json"), 10);
  touch(join(app, "node_modules/x/index.js"), 8_000);
  const quiet = { ...sys, run: async () => ({ ok: true, output: "" }) };
  const engine = new Engine(quiet);
  await engine.overview([join(root, "dev")]);
  const rec = await engine.sleepProject(app, true, true);
  const s = await engine.historySummary();
  expect(s.events).toHaveLength(1);
  expect(s.events[0]).toMatchObject({ kind: "sleep", name: "app", bytes: rec.freedBytes, auto: true });
  expect(s.freedBytes).toBe(rec.freedBytes);
});

test("sleeps made before the history existed are counted once", async () => {
  const { root, sys } = sandbox();
  const h = await History.open(sys, join(root, "history.toml"));
  await h.add({ at: 2000, kind: "sleep", name: "new", bytes: 5 });
  const burrow = [
    { name: "old", sleptAt: 1000, freedBytes: 100 },
    { name: "new", sleptAt: 2001, freedBytes: 5 },
  ];
  expect(await h.backfill(burrow)).toBe(true);
  expect(await h.backfill(burrow)).toBe(false);
  const s = (await History.open(sys, join(root, "history.toml"))).summary();
  expect(s.freedBytes).toBe(105);
  expect(s.events.map((e) => e.name)).toEqual(["new", "old"]);
});
