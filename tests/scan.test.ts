import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { clean } from "../src/core/clean";
import { builtinRules, parseRules } from "../src/core/rules";
import { groupProjects } from "../src/core/projects";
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

test("creative projects: Final Cut Pro library, Lightroom catalog, Premiere previews", async () => {
  const { root, sys } = sandbox();
  const lib = join(root, "Movies/Mariage.fcpbundle");
  touch(join(lib, "2024-06-01/CurrentVersion.fcpevent"), 10);
  touch(join(lib, "2024-06-01/Render Files/High Quality Media/a.mov"), 30_000);
  touch(join(lib, "2024-06-01/Transcoded Media/Proxy Media/b.mov"), 20_000);
  touch(join(lib, "2024-06-01/Original Media/rush.mov"), 90_000);
  touch(join(root, "Photos/Catalog.lrcat"), 10);
  touch(join(root, "Photos/Catalog Previews.lrdata/p"), 10_000);
  touch(join(root, "Photos/Catalog Smart Previews.lrdata/p"), 10_000);
  touch(join(root, "Edit/clip.prproj"), 10);
  touch(join(root, "Edit/Adobe Premiere Pro Video Previews/v"), 10_000);
  // A "Render Files" folder outside a Final Cut Pro event is left alone.
  touch(join(root, "Other/Render Files/x"), 10_000);

  const report = await scanProjects(sys, root);
  expect(report.findings.map((f) => f.ruleId).sort()).toEqual([
    "fcp-render-files", "fcp-transcoded-media", "lightroom-previews", "lightroom-smart-previews", "premiere-video-previews",
  ]);
  const projects = await groupProjects(sys, report.findings, root);
  expect(projects.map((p) => p.name).sort()).toEqual(["Edit", "Mariage", "Photos"]);
});

test("tool installs are never Leftovers: ~/.nvm global packages, hidden home folders", async () => {
  const { sys } = sandbox();
  const home = sys.home;
  // nvm is a git clone, and npm's own dependencies look like a project's node_modules.
  mkdirSync(join(home, ".nvm/.git"), { recursive: true });
  touch(join(home, ".nvm/versions/node/v22.12.0/lib/node_modules/npm/package.json"), 10);
  touch(join(home, ".nvm/versions/node/v22.12.0/lib/node_modules/npm/node_modules/x/i.js"), 10_000);
  touch(join(home, ".somecli/pkg/package.json"), 10);
  touch(join(home, ".somecli/pkg/node_modules/x.js"), 10_000);
  // A global install outside the home folder (Homebrew prefix).
  touch(join(home, "brew/lib/node_modules/pnpm/package.json"), 10);
  touch(join(home, "brew/lib/node_modules/pnpm/node_modules/y.js"), 10_000);
  touch(join(home, "dev/app/package.json"), 10);
  touch(join(home, "dev/app/node_modules/z.js"), 10_000);

  const report = await scanProjects(sys, home);
  expect(report.findings.map((f) => f.path)).toEqual([join(home, "dev/app/node_modules")]);

  const out = await clean(sys, [join(home, ".nvm/versions/node/v22.12.0/lib/node_modules/npm/node_modules")], true);
  expect(out[0].error).toMatch(/never touched/);
  expect(existsSync(join(home, ".nvm/versions/node/v22.12.0/lib/node_modules/npm/node_modules/x/i.js"))).toBe(true);
});

test("finds game engine, Xcode, SwiftPM, Android NDK and Go leftovers", async () => {
  const { root, sys } = sandbox();
  // Unity: Library (skipped elsewhere, like macOS's ~/Library) and Temp, next to ProjectSettings
  mkdirSync(join(root, "game/ProjectSettings"), { recursive: true });
  touch(join(root, "game/Library/ArtifactDB"), 50_000);
  touch(join(root, "game/Temp/x"), 10_000);
  touch(join(root, "game/Assembly-CSharp.csproj"), 10);
  touch(join(root, "game/obj/Debug/x"), 10_000);
  // A Library that is not Unity's is neither reported nor walked into
  touch(join(root, "Library/Caches/node_modules/x.js"), 10_000);
  touch(join(root, "Library/package.json"), 10);
  // Godot, Unreal
  touch(join(root, "g2/project.godot"), 10);
  touch(join(root, "g2/.godot/imported/x"), 10_000);
  touch(join(root, "u/Shooter.uproject"), 10);
  touch(join(root, "u/Intermediate/x"), 10_000);
  // Xcode and SwiftPM
  mkdirSync(join(root, "ios/App.xcodeproj"), { recursive: true });
  touch(join(root, "ios/build/x"), 10_000);
  touch(join(root, "pkg/Package.swift"), 10);
  touch(join(root, "pkg/.build/x"), 10_000);
  // Android NDK, Go vendor
  touch(join(root, "android/app/build.gradle"), 10);
  touch(join(root, "android/app/.cxx/x"), 10_000);
  touch(join(root, "gosvc/go.mod"), 10);
  touch(join(root, "gosvc/vendor/x.go"), 10_000);

  const report = await scanProjects(sys, root);
  const found = Object.fromEntries(report.findings.map((f) => [f.path.slice(root.length + 1), f.ruleId]));
  expect(found).toEqual({
    "game/Library": "unity-library",
    "game/Temp": "unity-temp",
    "game/obj": "unity-obj",
    "g2/.godot": "godot",
    "u/Intermediate": "unreal-intermediate",
    "ios/build": "xcode-build",
    "pkg/.build": "swiftpm-build",
    "android/app/.cxx": "android-cxx",
    "gosvc/vendor": "go-vendor",
  });
});
