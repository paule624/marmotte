import type { Finding, ScanReport } from "./api";

/** Fake scan used when the UI runs outside Tauri, so the front can be worked on in a browser. */
export function mockReport(root: string, includeCaches: boolean): ScanReport {
  const day = 86_400;
  const now = Math.floor(Date.now() / 1000);
  const p = (
    project: string,
    dir: string,
    ruleId: string,
    ruleName: string,
    ecosystem: string,
    mb: number,
    daysAgo: number,
  ): Finding => ({
    path: `${root}/dev/${project}/${dir}`,
    kind: "project",
    ruleId,
    ruleName,
    ecosystem,
    safety: ruleId === "composer-vendor" ? "caution" : "safe",
    regenerate: "",
    project: `${root}/dev/${project}`,
    sizeBytes: mb * 1024 * 1024,
    lastModified: now - daysAgo * day,
  });
  const findings: Finding[] = [
    p("orbis", "node_modules", "node_modules", "node_modules", "JavaScript", 1240, 3),
    p("orbis", ".next", "next", "Next.js (.next)", "JavaScript", 420, 3),
    p("ohletter", "node_modules", "node_modules", "node_modules", "JavaScript", 980, 12),
    p("ohletter", ".turbo", "turbo", "Turborepo (.turbo)", "JavaScript", 85, 12),
    p("cecapp", "node_modules", "node_modules", "node_modules", "JavaScript", 1630, 40),
    p("cecapp/apps/expo/android", "build", "gradle-build", "Gradle (build)", "JVM / Android", 2100, 40),
    p("cecapp/apps/expo/android", ".gradle", "gradle-project-cache", "Gradle (.gradle)", "JVM / Android", 310, 40),
    p("calendrier", "node_modules", "node_modules", "node_modules", "JavaScript", 1180, 6),
    p("calendrier/ios", "Pods", "cocoapods", "CocoaPods (Pods)", "Apple", 760, 6),
    p("exuvia", "target", "cargo-target", "Cargo (target)", "Rust", 3400, 0),
    p("seira", "vendor", "composer-vendor", "Composer (vendor)", "PHP", 140, 400),
    p("seira", "node_modules", "node_modules", "node_modules", "JavaScript", 520, 400),
    p("ml-tp", ".venv", "python-venv", "Environnement virtuel Python", "Python", 2900, 210),
    p("supa-chess", "node_modules", "node_modules", "node_modules", "JavaScript", 640, 180),
    p("leboncoin-guessr", "node_modules", "node_modules", "node_modules", "JavaScript", 450, 95),
  ];
  if (includeCaches) {
    const c = (id: string, name: string, eco: string, path: string, mb: number): Finding => ({
      path: `${root}/${path}`,
      kind: "cache",
      ruleId: id,
      ruleName: name,
      ecosystem: eco,
      safety: "safe",
      regenerate: "",
      project: `${root}/${path}`,
      sizeBytes: mb * 1024 * 1024,
      lastModified: now - 2 * day,
    });
    findings.push(
      c("xcode-derived-data", "Xcode DerivedData", "Apple", "Library/Developer/Xcode/DerivedData", 14_200),
      c("ios-device-support", "iOS DeviceSupport", "Apple", "Library/Developer/Xcode/iOS DeviceSupport", 6_800),
      c("gradle-caches", "Gradle (caches globaux)", "JVM / Android", ".gradle/caches", 5_300),
      c("pnpm-store", "Store pnpm", "JavaScript", "Library/pnpm/store", 4_100),
      c("npm-cache", "Cache npm", "JavaScript", ".npm/_cacache", 2_200),
      c("cargo-registry", "Cargo (registry)", "Rust", ".cargo/registry", 1_100),
    );
  }
  findings.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return {
    root,
    findings,
    totalBytes: findings.reduce((s, f) => s + f.sizeBytes, 0),
    dirsVisited: 48_213,
  };
}
