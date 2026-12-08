import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { nodeSys } from "./node-sys";

export function touch(p: string, bytes: number) {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, "x".repeat(bytes));
}

/** A fresh temporary folder and a `Sys` whose home and data folder live inside it. */
export function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "marmotte-"));
  return { root, sys: nodeSys(join(root, "home"), join(root, "data")) };
}
