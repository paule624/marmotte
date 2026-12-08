import { existsSync, linkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findDuplicates, removeDuplicate } from "../src/core/duplicates";
import { sandbox, touch } from "./helpers";

const opts = { minBytes: 1000, maxDepth: 20 };
const write = (p: string, content: string, ageDays = 0) => {
  touch(p, 0);
  writeFileSync(p, content);
  const t = Date.now() / 1000 - ageDays * 86_400;
  utimesSync(p, t, t);
};

test("groups identical files, keeps the oldest, ignores lookalikes and packages", async () => {
  const { root, sys } = sandbox();
  const big = "a".repeat(100_000);
  write(join(root, "Downloads/rush.mov"), big, 1);
  write(join(root, "Movies/rush.mov"), big, 30); // oldest: kept
  write(join(root, "Desktop/rush copie.mov"), big, 2);
  // Same size, same first 64 KB, different end: not a duplicate.
  write(join(root, "Desktop/other.mov"), "a".repeat(99_999) + "b");
  // Too small to bother.
  write(join(root, "a.txt"), "x".repeat(10));
  write(join(root, "b.txt"), "x".repeat(10));
  // Inside a Photos library or a node_modules: never touched.
  write(join(root, "Pictures/Photos Library.photoslibrary/originals/rush.mov"), big);
  touch(join(root, "web/package.json"), 10);
  write(join(root, "web/node_modules/x/rush.mov"), big);
  // A hard link frees nothing.
  linkSync(join(root, "Movies/rush.mov"), join(root, "Movies/rush-link.mov"));

  const report = await findDuplicates(sys, root, opts);
  expect(report.groups).toHaveLength(1);
  const [g] = report.groups;
  expect(g.keep.path).toBe(join(root, "Movies/rush.mov"));
  expect(g.copies.map((c) => c.path)).toEqual([join(root, "Desktop/rush copie.mov"), join(root, "Downloads/rush.mov")]);
  expect(g.wastedBytes).toBe(200_000);
  expect(report.wastedBytes).toBe(200_000);
});

test("a copy is removed only if it is still identical to the kept file", async () => {
  const { root, sys } = sandbox();
  write(join(root, "a.bin"), "z".repeat(5000));
  write(join(root, "b.bin"), "z".repeat(5000));
  write(join(root, "c.bin"), "z".repeat(4999) + "y");

  await expect(removeDuplicate(sys, join(root, "a.bin"), join(root, "c.bin"), true)).rejects.toThrow(/no longer identical/);
  await expect(removeDuplicate(sys, join(root, "a.bin"), join(root, "a.bin"), true)).rejects.toThrow();
  await removeDuplicate(sys, join(root, "a.bin"), join(root, "b.bin"), true);
  expect(existsSync(join(root, "b.bin"))).toBe(false);
  expect(existsSync(join(root, "a.bin"))).toBe(true);
  await expect(removeDuplicate(sys, join(root, "a.bin"), join(root, "b.bin"), true)).rejects.toThrow(/gone/);
});
