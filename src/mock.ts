import type { Finding, Overview, Project } from "./api";

/** Fake data used when the UI runs outside Tauri, so the front can be worked on in a browser. */
export function mockOverview(root: string): Overview {
  const now = Math.floor(Date.now() / 1000);
  const day = 86_400;
  const mb = 1024 * 1024;

  const project = (name: string, daysAgo: number, wake: string, parts: [string, string, string, number][]): Project => {
    const r = `${root}/${name}`;
    const findings: Finding[] = parts.map(([dir, ruleName, ecosystem, size]) => ({
      path: `${r}/${dir}`,
      kind: "project",
      ruleId: dir,
      ruleName,
      ecosystem,
      safety: "safe",
      hint: wake,
      project: r,
      sizeBytes: size * mb,
      lastModified: now - daysAgo * day,
    }));
    return {
      root: r,
      name,
      isGit: true,
      worktreeOf: null,
      lastActivity: now - daysAgo * day,
      ecosystems: [...new Set(findings.map((f) => f.ecosystem))],
      findings,
      totalBytes: findings.reduce((s, f) => s + f.sizeBytes, 0),
      wake: wake ? [{ cwd: r, run: wake }] : [],
    };
  };

  const monorepo = project("old-monorepo", 400, "npm install", [
    ["node_modules", "node_modules", "JavaScript", 310],
    ["packages/api/node_modules", "node_modules", "JavaScript", 220],
    ["packages/web/node_modules", "node_modules", "JavaScript", 260],
    ["packages/web/.next", "Next.js (.next)", "JavaScript", 120],
    ["packages/ui/.turbo", "Turborepo (.turbo)", "JavaScript", 1],
    ["packages/ui/node_modules", "node_modules", "JavaScript", 90],
  ]);
  monorepo.wake = ["", "/packages/api", "/packages/web", "/packages/ui"].map((d) => ({ cwd: monorepo.root + d, run: "npm install" }));
  const awake = [
    monorepo,
    project("seira", 410, "composer install", [["node_modules", "node_modules", "JavaScript", 520], ["vendor", "Composer (vendor)", "PHP", 140]]),
    project("ml-tp", 215, "uv sync", [[".venv", "Python virtualenv", "Python", 2900]]),
    project("supa-chess", 182, "pnpm install", [["node_modules", "node_modules", "JavaScript", 640], [".turbo", "Turborepo (.turbo)", "JavaScript", 90]]),
    project("leboncoin-guessr", 96, "npm install", [["node_modules", "node_modules", "JavaScript", 450], [".next", "Next.js (.next)", "JavaScript", 210]]),
    project("cecapp", 41, "pnpm install", [["node_modules", "node_modules", "JavaScript", 1630], ["apps/expo/android/build", "Gradle (build)", "JVM / Android", 2100]]),
    project("ohletter", 12, "pnpm install", [["node_modules", "node_modules", "JavaScript", 980], [".next", "Next.js (.next)", "JavaScript", 380]]),
    project("calendrier-liturgique", 6, "pnpm install", [["node_modules", "node_modules", "JavaScript", 1180], ["ios/Pods", "CocoaPods (Pods)", "Apple", 760]]),
    project("marmotte", 0, "", [["target", "Cargo (target)", "Rust", 3400]]),
  ];

  const cache = (ruleId: string, ruleName: string, ecosystem: string, path: string, size: number): Finding => ({
    path: `/Users/demo/${path}`,
    kind: "cache",
    ruleId,
    ruleName,
    ecosystem,
    safety: "safe",
    hint: "",
    project: `/Users/demo/${path}`,
    sizeBytes: size * mb,
    lastModified: now - 2 * day,
  });

  return {
    root,
    awake,
    sleeping: [
      {
        project: `${root}/bad-pitch`,
        name: "bad-pitch",
        ecosystems: ["JavaScript"],
        sleptAt: now - 20 * day,
        freedBytes: 1240 * mb,
        removed: [],
        wake: [{ cwd: `${root}/bad-pitch`, run: "pnpm install" }],
      },
    ],
    caches: [
      cache("xcode-derived-data", "Xcode DerivedData", "Apple", "Library/Developer/Xcode/DerivedData", 14_200),
      cache("gradle-caches", "Gradle (global caches)", "JVM / Android", ".gradle/caches", 5_300),
      cache("pnpm-store", "pnpm store", "JavaScript", "Library/pnpm/store", 4_100),
      cache("npm-cache", "npm cache", "JavaScript", ".npm/_cacache", 2_200),
    ],
    dirsVisited: 48_213,
  };
}
