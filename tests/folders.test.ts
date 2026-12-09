import { utimesSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findDuplicates } from "../src/core/duplicates";
import { Engine } from "../src/core/engine";
import { distinctRoots, isIgnored } from "../src/core/scan";
import { sandbox, touch } from "./helpers";

test("a folder inside another one is scanned once", () => {
  expect(distinctRoots(["/a/dev", "/a/dev/app", "/b/", "/b"])).toEqual(["/a/dev", "/b"]);
  expect(isIgnored("/a/dev/old/x", ["/a/dev/old/"])).toBe(true);
  expect(isIgnored("/a/dev/older", ["/a/dev/old"])).toBe(false);
});

test("scans several folders and leaves ignored ones alone", async () => {
  const { root, sys } = sandbox();
  const dev = join(root, "dev");
  const docs = join(root, "Documents");
  for (const p of [join(dev, "web"), join(dev, "archive/old"), join(docs, "thesis-site")]) {
    touch(join(p, "package.json"), 10);
    touch(join(p, "node_modules/x/index.js"), 5_000);
  }
  const engine = new Engine(sys);
  const all = await engine.overview([dev, docs]);
  expect(all.awake.map((p) => p.name).sort()).toEqual(["old", "thesis-site", "web"]);

  const some = await engine.overview([dev, docs], [join(dev, "archive")]);
  expect(some.awake.map((p) => p.name).sort()).toEqual(["thesis-site", "web"]);
  expect(some.roots).toEqual([dev, docs]);
});

test("finds a duplicate across two folders, not inside an ignored one", async () => {
  const { root, sys } = sandbox();
  touch(join(root, "a/movie.mov"), 2_000);
  touch(join(root, "b/movie copy.mov"), 2_000);
  touch(join(root, "b/skip/movie again.mov"), 2_000);
  utimesSync(join(root, "a/movie.mov"), 1_000_000, 1_000_000); // the oldest copy is the one kept
  const opts = { minBytes: 1_000, maxDepth: 5, ignore: [join(root, "b/skip")] };
  const report = await findDuplicates(sys, [join(root, "a"), join(root, "b")], opts);
  expect(report.groups).toHaveLength(1);
  expect(report.groups[0].copies.map((c) => c.path)).toEqual([join(root, "b/movie copy.mov")]);
});
