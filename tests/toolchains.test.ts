import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { avdImage, oldSimulatorRuntimes, parseUnavailableSimulators, removeToolchain, unusedAndroidImages, unusedNodeVersions, versionsInUse } from "../src/core/toolchains";
import { sandbox, touch } from "./helpers";

test("versions in use: newest always, newest match for each spec", () => {
  const installed = ["v16.20.2", "v18.17.0", "v18.20.4", "v20.11.1", "v22.3.0"];
  expect([...versionsInUse(installed, ["18", "lts/*", "v20.11.1"])].sort()).toEqual(["v18.20.4", "v20.11.1", "v22.3.0"]);
  expect([...versionsInUse(installed, [])]).toEqual(["v22.3.0"]);
});

test("unused nvm versions are listed and removed, used ones are refused", async () => {
  const { root, sys } = sandbox();
  const nvm = join(sys.home, ".nvm/versions/node");
  for (const v of ["v16.20.2", "v18.20.4", "v22.3.0"]) touch(join(nvm, v, "bin/node"), 5_000);
  touch(join(root, "proj/.nvmrc"), 0);
  writeFileSync(join(root, "proj/.nvmrc"), "18\n");

  // `node --version` exists on the test machine: leave the shell out.
  const quiet = { ...sys, run: async () => ({ ok: false, output: "" }) };
  const items = await unusedNodeVersions(quiet, [join(root, "proj/.nvmrc")]);
  expect(items.map((i) => i.label)).toEqual(["v16.20.2"]);
  expect(items[0].manager).toBe("nvm");

  await expect(removeToolchain(quiet, `node:${join(nvm, "v18.20.4")}`, true, [join(root, "proj/.nvmrc")])).rejects.toThrow(/in use/);
  await expect(removeToolchain(quiet, `node:${join(root, "proj")}`, true, [])).rejects.toThrow(/not a Node/);
  await removeToolchain(quiet, items[0].id, true, [join(root, "proj/.nvmrc")]);
  expect(existsSync(join(nvm, "v16.20.2"))).toBe(false);
  expect(existsSync(join(nvm, "v18.20.4"))).toBe(true);
});

test("unavailable simulators are read from simctl", () => {
  const json = JSON.stringify({
    devices: {
      "com.apple.CoreSimulator.SimRuntime.iOS-16-4": [{ udid: "A", isAvailable: false, dataPath: "/x/A/data" }],
      "com.apple.CoreSimulator.SimRuntime.iOS-18-0": [{ udid: "B", isAvailable: true }],
    },
  });
  expect(parseUnavailableSimulators(json).map((d) => d.udid)).toEqual(["A"]);
  expect(parseUnavailableSimulators("not json")).toEqual([]);
});

test("old simulator runtimes: older than the newest, idle for 3 months, deletable", () => {
  const now = Date.parse("2026-12-08T12:00:00Z") / 1000;
  const ios = "com.apple.platform.iphonesimulator";
  const json = JSON.stringify({
    a: { identifier: "A", version: "17.5", platformIdentifier: ios, sizeBytes: 7e9, lastUsedAt: "2026-03-01T10:00:00Z" },
    // Old but used last month: still tested on.
    b: { identifier: "B", version: "18.4", platformIdentifier: ios, lastUsedAt: "2026-11-19T09:34:10Z" },
    c: { identifier: "C", version: "27.2", platformIdentifier: ios, lastUsedAt: "2026-11-19T10:01:24Z" },
    // Same version as the newest (a device-specific build), never used: kept.
    d: { identifier: "D", version: "27.2", platformIdentifier: ios },
    e: { identifier: "E", version: "16.4", platformIdentifier: ios, deletable: false },
    f: { identifier: "F", version: "15.0", platformIdentifier: ios },
  });
  expect(oldSimulatorRuntimes(json, now).map((r) => r.identifier)).toEqual(["A", "F"]);
});

test("Android images that no emulator uses", async () => {
  const { sys } = sandbox();
  const sdk = join(sys.home, "Library/Android/sdk/system-images");
  touch(join(sdk, "android-34/google_apis/arm64-v8a/system.img"), 30_000);
  touch(join(sdk, "android-33/google_apis/arm64-v8a/system.img"), 20_000);
  touch(join(sys.home, ".android/avd/Pixel_8.avd/config.ini"), 0);
  writeFileSync(join(sys.home, ".android/avd/Pixel_8.avd/config.ini"), "hw.lcd.density=420\nimage.sysdir.1=system-images/android-34/google_apis/arm64-v8a/\n");
  const quiet = { ...sys, run: async () => ({ ok: false, output: "" }) };

  const items = await unusedAndroidImages(quiet);
  expect(items.map((i) => i.label)).toEqual(["Android 33 · google_apis · arm64-v8a"]);
  await expect(removeToolchain(quiet, `android:${join(sdk, "android-34/google_apis/arm64-v8a")}`, true, [])).rejects.toThrow(/used/);
  await removeToolchain(quiet, items[0].id, true, []);
  expect(existsSync(join(sdk, "android-33/google_apis/arm64-v8a"))).toBe(false);
  expect(existsSync(join(sdk, "android-34/google_apis/arm64-v8a/system.img"))).toBe(true);
  expect(avdImage("image.sysdir.1 = system-images/x/y/z/\n")).toBe("system-images/x/y/z");
});
