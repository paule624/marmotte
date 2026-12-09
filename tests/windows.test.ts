import { join } from "node:path";
import { expect, test } from "vitest";
import { groupProjects } from "../src/core/projects";
import { builtinRules, cachesForOs } from "../src/core/rules";
import { scanProjects } from "../src/core/scan";
import { wakePlan } from "../src/core/sleep";
import { path, toPosix } from "../src/core/sys";
import { sandbox, touch } from "./helpers";

test("Windows paths become POSIX paths the engine can split", () => {
  const p = toPosix("C:\\Users\\pe\\dev\\app\\node_modules");
  expect(p).toBe("C:/Users/pe/dev/app/node_modules");
  expect(path.name(p)).toBe("node_modules");
  expect(path.parent(p)).toBe("C:/Users/pe/dev/app");
  expect(path.join("C:/Users/pe", "AppData/Local")).toBe("C:/Users/pe/AppData/Local");
});

test("on Windows, a virtualenv wakes up with its PowerShell command", async () => {
  const { root, sys } = sandbox();
  touch(join(root, "dev/py/requirements.txt"), 10);
  touch(join(root, "dev/py/.venv/pyvenv.cfg"), 10);
  const win = { ...sys, os: "windows" };
  const report = await scanProjects(win, join(root, "dev"));
  const [project] = await groupProjects(win, report.findings, join(root, "dev"));
  const [cmd] = await wakePlan(win, project);
  expect(cmd.run).toBe("python -m venv .venv; if ($?) { .venv/Scripts/pip install -r requirements.txt }");
  // Elsewhere, the Unix one.
  expect((await wakePlan(sys, project))[0].run).toBe("python3 -m venv .venv && .venv/bin/pip install -r requirements.txt");
});

test("Windows gets its caches in AppData, and none of the Apple ones", () => {
  const caches = cachesForOs(builtinRules(), { home: "C:/Users/pe", os: "windows" } as never);
  const paths = caches.flatMap((c) => c.paths);
  expect(paths).toContain("C:/Users/pe/AppData/Local/npm-cache/_cacache");
  expect(paths).toContain("C:/Users/pe/.cargo/registry");
  expect(caches.some((c) => c.rule.ecosystem === "Apple")).toBe(false);
});
