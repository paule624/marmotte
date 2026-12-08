import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { clean } from "../src/core/clean";
import { builtinRules, parseRules } from "../src/core/rules";
import { scanProjects } from "../src/core/scan";
import { sandbox, touch } from "./helpers";

test("built-in rules parse", () => {
  const r = builtinRules();
  expect(r.projects.length).toBeGreaterThan(20);
  expect(r.caches.length).toBeGreaterThan(0);
  expect(r.projects.find((p) => p.id === "node_modules")?.wake[0]).toEqual({ if: "pnpm-lock.yaml", run: "pnpm install" });
});

test("finds node_modules and cargo target but not lookalikes", async () => {
  const { root, sys } = sandbox();
  touch(join(root, "web/package.json"), 10);
  touch(join(root, "web/node_modules/react/index.js"), 50_000);
  // Nested node_modules inside node_modules must not be reported twice
  touch(join(root, "web/node_modules/a/node_modules/b/x.js"), 50_000);
  touch(join(root, "cli/Cargo.toml"), 10);
  touch(join(root, "cli/target/debug/cli"), 100_000);
  // A "target" folder that is not a Cargo target
  touch(join(root, "photos/target/holiday.jpg"), 100_000);
  // A "build" folder with no Gradle/Flutter marker
  touch(join(root, "docs/build/index.html"), 100_000);
  // A venv: recognised by pyvenv.cfg inside it
  touch(join(root, "py/.venv/pyvenv.cfg"), 10);
  touch(join(root, "py/.venv/lib/site.py"), 20_000);
  // A ".venv" without pyvenv.cfg
  touch(join(root, "other/.venv/notes.txt"), 20_000);
  touch(join(root, "web/.nvmrc"), 2);

  const report = await scanProjects(sys, root);
  expect(report.findings.map((f) => f.ruleId).sort()).toEqual(["cargo-target", "node_modules", "python-venv"]);
  expect(report.totalBytes).toBeGreaterThanOrEqual(200_000);
  expect(report.nodeVersionFiles).toEqual([join(root, "web/.nvmrc")]);
});

test("*.csproj glob marker", async () => {
  const { root, sys } = sandbox();
  touch(join(root, "app/App.csproj"), 10);
  touch(join(root, "app/bin/Debug/app.dll"), 5_000);
  const report = await scanProjects(sys, root);
  expect(report.findings.map((f) => f.ruleId)).toEqual(["dotnet-bin"]);
});

test("clean refuses unknown folders and removes known ones", async () => {
  const { root, sys } = sandbox();
  touch(join(root, "web/package.json"), 10);
  touch(join(root, "web/node_modules/x.js"), 10);
  touch(join(root, "web/src/main.js"), 10);
  mkdirSync(join(root, "nothing"));

  const out = await clean(sys, [join(root, "web/src"), join(root, "web/node_modules"), join(root, "missing")], true);
  expect(out[0].ok).toBe(false);
  expect(existsSync(join(root, "web/src/main.js"))).toBe(true);
  expect(out[1].ok).toBe(true);
  expect(existsSync(join(root, "web/node_modules"))).toBe(false);
  expect(out[2].ok).toBe(false);
});

test("duplicate rule ids are rejected", () => {
  const src = `[[project]]\nid = "x"\nname = "x"\necosystem = "x"\ndir = "x"\nsafety = "safe"\n`;
  expect(() => parseRules([src, src])).toThrow(/duplicate/);
});
