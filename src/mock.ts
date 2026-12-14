import type { HistorySummary } from "./core/history";
import type { AiOverview, DuplicateReport, Finding, Overview, Project } from "./api";

/** Fake data used when the UI runs outside Tauri, so the front can be worked on in a browser. */
export function mockOverview(roots: string[], ignore: string[] = []): Overview {
  const root = roots[0] ?? "/Users/demo/dev";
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
      docker: null,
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
  const chess = project("chess-club", 182, "pnpm install", [["node_modules", "node_modules", "JavaScript", 640], [".turbo", "Turborepo (.turbo)", "JavaScript", 90]]);
  chess.docker = {
    composeProject: "chess-club",
    dir: chess.root,
    images: [
      { id: "a1", name: "chess-club-server:local", sizeBytes: 331 * mb },
      { id: "a2", name: "chess-club-web:local", sizeBytes: 90 * mb },
    ],
    totalBytes: 421 * mb,
  };
  chess.totalBytes += 421 * mb;
  chess.ecosystems.push("Docker");
  chess.wake.push({ cwd: chess.root, run: "docker compose build" });
  const awake = [
    chess,
    monorepo,
    project("recipe-box", 410, "composer install", [["node_modules", "node_modules", "JavaScript", 520], ["vendor", "Composer (vendor)", "PHP", 140]]),
    project("ml-homework", 215, "uv sync", [[".venv", "Python virtualenv", "Python", 2900]]),
    project("price-guesser", 96, "npm install", [["node_modules", "node_modules", "JavaScript", 450], [".next", "Next.js (.next)", "JavaScript", 210]]),
    project("bakery-app", 41, "pnpm install", [["node_modules", "node_modules", "JavaScript", 1630], ["apps/expo/android/build", "Gradle (build)", "JVM / Android", 2100]]),
    project("newsletter-kit", 12, "pnpm install", [["node_modules", "node_modules", "JavaScript", 980], [".next", "Next.js (.next)", "JavaScript", 380]]),
    project("habit-tracker", 6, "pnpm install", [["node_modules", "node_modules", "JavaScript", 1180], ["ios/Pods", "CocoaPods (Pods)", "Apple", 760]]),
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
    roots,
    ignore,
    awake: awake.filter((p) => !ignore.some((i) => p.root === i || p.root.startsWith(i + "/"))),
    sleeping: [
      {
        project: `${root}/old-portfolio`,
        name: "old-portfolio",
        ecosystems: ["JavaScript"],
        sleptAt: now - 20 * day,
        freedBytes: 1240 * mb,
        removed: [`${root}/old-portfolio/node_modules`, `${root}/old-portfolio/.next`],
        trashed: [
          { path: `${root}/old-portfolio/node_modules`, ticket: "/Users/demo/.Trash/node_modules" },
          { path: `${root}/old-portfolio/.next`, ticket: "/Users/demo/.Trash/.next" },
        ],
        wake: [{ cwd: `${root}/old-portfolio`, run: "pnpm install" }],
        items: [
          { kind: "node_modules", label: "node_modules", sizeBytes: 980 * mb },
          { kind: "Next.js (.next)", label: ".next", sizeBytes: 260 * mb },
        ],
      },
    ],
    caches: [
      cache("xcode-derived-data", "Xcode DerivedData", "Apple", "Library/Developer/Xcode/DerivedData", 14_200),
      cache("gradle-caches", "Gradle (global caches)", "JVM / Android", ".gradle/caches", 5_300),
      cache("pnpm-store", "pnpm store", "JavaScript", "Library/pnpm/store", 4_100),
      cache("npm-cache", "npm cache", "JavaScript", ".npm/_cacache", 2_200),
    ],
    dockerPantry: [
      { id: "build-cache", reclaimableBytes: 5_100_000_000 },
      { id: "unused-images", reclaimableBytes: 8_500_000_000 },
    ],
    toolchains: [
      { id: "node:/Users/demo/.nvm/versions/node/v16.20.2", kind: "node-version", label: "v16.20.2", manager: "nvm", sizeBytes: 96 * mb, count: 1 },
      { id: "node:/Users/demo/.nvm/versions/node/v18.17.0", kind: "node-version", label: "v18.17.0", manager: "nvm", sizeBytes: 104 * mb, count: 1 },
      { id: "runtime:A1", kind: "simulator-runtime", label: "iOS 17.5", manager: "Xcode", sizeBytes: 7_400 * mb, count: 1 },
      { id: "android:/Users/demo/Library/Android/sdk/system-images/android-33/google_apis/arm64-v8a", kind: "android-image", label: "Android 33 · google_apis · arm64-v8a", manager: "Android SDK", sizeBytes: 2_900 * mb, count: 1 },
      { id: "simulators:unavailable", kind: "unavailable-simulators", label: "7", manager: "Xcode", sizeBytes: 6_300 * mb, count: 7 },
    ],
    ai: mockAi(),
    dirsVisited: 48_213,
  };
}

/** The AI tab of the demo: sizes close to a real Mac that uses Claude Code every day. */
function mockAi(): AiOverview {
  const mb = 1024 * 1024;
  const now = Math.floor(Date.now() / 1000);
  const home = "/Users/demo";
  const appSupport = `${home}/Library/Application Support`;
  const aiCache = (ruleId: string, ruleName: string, ecosystem: string, path: string, size: number, safety: "safe" | "caution", hint: string): Finding => ({
    path, kind: "cache", ruleId, ruleName, ecosystem, safety, section: "ai", hint, project: path, sizeBytes: size * mb, lastModified: now - 86_400,
  });
  const version = (v: string, size: number) => ({
    id: `claude-code:${home}/.local/share/claude/versions/${v}`, tool: "Claude Code", label: v,
    path: `${home}/.local/share/claude/versions/${v}`, sizeBytes: size * mb,
  });
  const tools = [
    { name: "Claude Desktop", paths: [`${appSupport}/Claude`], sizeBytes: 14_100 * mb },
    { name: "Ollama", paths: [`${home}/.ollama`], sizeBytes: 9_400 * mb },
    { name: "Claude Code", paths: [`${home}/.claude`, `${home}/.local/share/claude`], sizeBytes: 5_000 * mb },
    { name: "Gemini CLI / Antigravity", paths: [`${home}/.gemini`], sizeBytes: 1_500 * mb },
    { name: "Cursor", paths: [`${home}/.cursor`, `${appSupport}/Cursor`], sizeBytes: 1_200 * mb },
  ];
  return {
    tools,
    totalBytes: tools.reduce((s, t) => s + t.sizeBytes, 0),
    versions: [version("2.1.332", 384), version("2.1.333", 398), version("2.1.334", 401), version("2.1.335", 404), version("2.1.336", 410), version("2.1.337", 412)],
    conversations: [
      { tool: "Claude Code", path: `${home}/.claude/projects`, sizeBytes: 1_500 * mb, sessions: 321, keepDays: 30, older: 64 },
      { tool: "Antigravity", path: `${home}/.gemini/antigravity/conversations`, sizeBytes: 208 * mb, sessions: null, keepDays: null, older: null },
    ],
    caches: [
      aiCache("claude-desktop-vm", "Claude Desktop virtual machine", "Claude Desktop", `${appSupport}/Claude/vm_bundles`, 11_000, "caution",
        "Downloaded again by Claude Desktop (several GB) the next time Cowork or a local agent needs it"),
      aiCache("ollama-models", "Ollama models", "Ollama", `${home}/.ollama/models`, 9_300, "caution",
        "`ollama pull <model>` downloads them again; a model made with `ollama create` cannot be"),
      aiCache("antigravity-recordings", "Antigravity browser recordings", "Gemini CLI / Antigravity", `${home}/.gemini/antigravity/browser_recordings`, 1_000, "caution",
        "Cannot be regenerated: videos of the agent's past browser sessions"),
      aiCache("claude-desktop-cache", "Claude Desktop cache", "Claude Desktop", `${appSupport}/Claude/Cache`, 826, "safe", "Rebuilt by Claude Desktop"),
      aiCache("claude-desktop-code-cache", "Claude Desktop code cache", "Claude Desktop", `${appSupport}/Claude/Code Cache`, 212, "safe", "Rebuilt by Claude Desktop"),
    ],
  };
}

export function mockDuplicates(roots: string[]): DuplicateReport {
  const now = Math.floor(Date.now() / 1000);
  const day = 86_400;
  const home = "/Users/demo";
  const group = (size: number, paths: string[]) => {
    const files = paths.map((p, i) => ({ path: `${home}/${p}`, mtime: now - (400 - i * 90) * day }));
    return { sizeBytes: size, hash: paths[0], keep: files[0], copies: files.slice(1), wastedBytes: size * (files.length - 1) };
  };
  const groups = [
    group(4_200_000_000, ["Movies/Mariage/rush-A001.mov", "Desktop/export/rush-A001.mov"]),
    group(1_300_000_000, ["Downloads/Xcode_16.dmg", "Downloads/Xcode_16 (1).dmg", "Downloads/Xcode_16 (2).dmg"]),
    group(812_000_000, ["Movies/Vlog/final.mp4", "Documents/final copie.mp4"]),
    group(24_000_000, ["Pictures/2023/IMG_2210.HEIC", "Downloads/IMG_2210.HEIC"]),
  ];
  return { roots, groups, wastedBytes: groups.reduce((s, g) => s + g.wastedBytes, 0), filesSeen: 9800 };
}

export function mockHistory(): HistorySummary {
  const now = Math.floor(Date.now() / 1000);
  const day = 86_400;
  const gb = 1024 ** 3;
  const events: HistorySummary["events"] = [
    { at: now - 2 * day, kind: "sleep", name: "old-monorepo", bytes: 1.0 * gb, auto: true },
    { at: now - 5 * day, kind: "toolchain", name: "Python 3.9.18 (pyenv)", bytes: 0.2 * gb },
    { at: now - 9 * day, kind: "wake", name: "old-portfolio", bytes: 1.2 * gb },
    { at: now - 20 * day, kind: "cache", name: "Xcode DerivedData", bytes: 14.3 * gb },
    { at: now - 24 * day, kind: "docker", name: "Docker build cache", bytes: 6.1 * gb },
    { at: now - 33 * day, kind: "sleep", name: "old-portfolio", bytes: 1.2 * gb },
    { at: now - 47 * day, kind: "duplicate", name: "rush-v3.mov", bytes: 2.4 * gb },
    { at: now - 70 * day, kind: "sleep", name: "recipe-box", bytes: 0.7 * gb },
    { at: now - 75 * day, kind: "cache", name: "pnpm store", bytes: 9.8 * gb },
  ];
  const freed = events.filter((e) => e.kind !== "wake").reduce((s, e) => s + e.bytes, 0);
  const months = new Map<string, number>();
  for (const e of events) if (e.kind !== "wake") {
    const m = new Date(e.at * 1000).toISOString().slice(0, 7);
    months.set(m, (months.get(m) ?? 0) + e.bytes);
  }
  return {
    freedBytes: freed,
    netBytes: freed - 1.2 * gb,
    months: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, freedBytes]) => ({ month, freedBytes })),
    events,
  };
}
