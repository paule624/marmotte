import { existsSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { aiConversations, aiTools, oldClaudeCodeVersions, removeAiVersion } from "../src/core/ai";
import { clean } from "../src/core/clean";
import { Engine } from "../src/core/engine";
import { builtinRules } from "../src/core/rules";
import type { RunResult, Sys } from "../src/core/sys";
import { sandbox, touch } from "./helpers";

/** A Sys whose shell answers `claude --version` and `readlink` as given (null: the command fails). */
function withShell(sys: Sys, version: string | null, link: string | null = null): Sys {
  return {
    ...sys,
    run: async (cmd: string): Promise<RunResult> => {
      if (cmd.startsWith("claude --version")) return version ? { ok: true, output: `${version} (Claude Code)\n` } : { ok: false, output: "" };
      if (cmd.startsWith("readlink")) return link ? { ok: true, output: `${link}\n` } : { ok: false, output: "" };
      return { ok: false, output: "" };
    },
  };
}

function versions(home: string, names: string[]) {
  const dir = join(home, ".local/share/claude/versions");
  for (const v of names) touch(join(dir, v), 20_000);
  return dir;
}

test("AI recipes parse and go to the AI tab, the others stay in the Pantry", () => {
  const r = builtinRules();
  const ai = r.caches.filter((c) => c.section === "ai");
  expect(ai.map((c) => c.id)).toContain("claude-desktop-vm");
  expect(ai.find((c) => c.id === "claude-desktop-vm")?.safety).toBe("caution");
  expect(r.caches.find((c) => c.id === "npm-cache")?.section).toBe("pantry");
});

test("old Claude Code versions: the newest and the one in use stay", async () => {
  const { sys } = sandbox();
  const dir = versions(sys.home, ["2.1.9", "2.1.10", "2.1.11", "2.1.12"]);
  touch(join(dir, "notes.txt"), 10);
  const s = withShell(sys, "2.1.10");
  const old = await oldClaudeCodeVersions(s);
  expect(old.map((v) => v.label).sort()).toEqual(["2.1.11", "2.1.9"]);
  expect(old[0].tool).toBe("Claude Code");
  expect(old.every((v) => v.sizeBytes > 0)).toBe(true);
});

test("the version ~/.local/bin/claude points to stays too", async () => {
  const { sys } = sandbox();
  const dir = versions(sys.home, ["2.1.1", "2.1.2", "2.1.3"]);
  const old = await oldClaudeCodeVersions(withShell(sys, null, join(dir, "2.1.1")));
  expect(old.map((v) => v.label)).toEqual(["2.1.2"]);
});

test("when the version in use cannot be read, the two newest stay", async () => {
  const { sys } = sandbox();
  versions(sys.home, ["1.0.1", "1.0.2", "1.0.3"]);
  const old = await oldClaudeCodeVersions(withShell(sys, null));
  expect(old.map((v) => v.label)).toEqual(["1.0.1"]);
});

test("removing a version checks it again", async () => {
  const { root, sys } = sandbox();
  const dir = versions(sys.home, ["2.1.1", "2.1.2", "2.1.3"]);
  const s = withShell(sys, "2.1.2");
  await expect(removeAiVersion(s, `claude-code:${join(dir, "2.1.3")}`, true)).rejects.toThrow(/newest, in use/);
  await expect(removeAiVersion(s, `claude-code:${join(dir, "2.1.2")}`, true)).rejects.toThrow(/newest, in use/);
  touch(join(root, "elsewhere/2.0.0"), 10);
  await expect(removeAiVersion(s, `claude-code:${join(root, "elsewhere/2.0.0")}`, true)).rejects.toThrow(/versions folder/);
  await expect(removeAiVersion(s, `node:${join(dir, "2.1.1")}`, true)).rejects.toThrow(/not a Claude Code/);
  const gone = await removeAiVersion(s, `claude-code:${join(dir, "2.1.1")}`, true);
  expect(gone.label).toBe("2.1.1");
  expect(existsSync(join(dir, "2.1.1"))).toBe(false);
  expect(existsSync(join(dir, "2.1.2"))).toBe(true);
});

test("Claude Code conversations are counted, with the cleanup setting", async () => {
  const { sys } = sandbox();
  const projects = join(sys.home, ".claude/projects");
  touch(join(projects, "-Users-me-app/old.jsonl"), 500_000);
  touch(join(projects, "-Users-me-app/new.jsonl"), 500_000);
  touch(join(projects, "-Users-me-app/memory/MEMORY.md"), 100);
  touch(join(projects, "-Users-me-site/a.jsonl"), 5_000);
  const twentyDays = Date.now() / 1000 - 20 * 86_400;
  utimesSync(join(projects, "-Users-me-app/old.jsonl"), twentyDays, twentyDays);
  writeFileSync(join(sys.home, ".claude/settings.json"), JSON.stringify({ cleanupPeriodDays: 10 }));
  touch(join(sys.home, ".codex/sessions/2026/12/01/rollout.jsonl"), 1_200_000);

  const conv = await aiConversations(sys);
  const claude = conv.find((c) => c.tool === "Claude Code");
  expect(claude).toMatchObject({ sessions: 3, older: 1, keepDays: 10 });
  expect(conv.find((c) => c.tool === "Codex")).toMatchObject({ sessions: null });
});

test("cleanupPeriodDays defaults to 30", async () => {
  const { sys } = sandbox();
  touch(join(sys.home, ".claude/projects/p/a.jsonl"), 1_200_000);
  const [c] = await aiConversations(sys);
  expect(c.keepDays).toBe(30);
});

test("tool totals only count what exists", async () => {
  const { sys } = sandbox();
  touch(join(sys.home, ".claude/projects/p/a.jsonl"), 300_000);
  touch(join(sys.home, ".local/share/claude/versions/2.1.1"), 900_000);
  touch(join(sys.home, ".ollama/models/blobs/x"), 2_000_000);
  touch(join(sys.home, ".codex/config.toml"), 100);
  const tools = await aiTools(sys);
  expect(tools.map((t) => t.name)).toEqual(["Ollama", "Claude Code"]);
  expect(tools[1].paths).toHaveLength(2);
});

test("the overview splits AI caches from the Pantry, and an AI cache can be emptied", async () => {
  const { root, sys } = sandbox();
  mkdirSync(join(root, "dev"), { recursive: true });
  touch(join(sys.home, ".ollama/models/blobs/x"), 2_000_000);
  touch(join(sys.home, ".npm/_cacache/index"), 40_000);
  const quiet = withShell(sys, null);
  const o = await new Engine(quiet).overview(join(root, "dev"));
  expect(o.caches.map((c) => c.ruleId)).toEqual(["npm-cache"]);
  expect(o.ai.caches.map((c) => c.ruleId)).toEqual(["ollama-models"]);
  expect(o.ai.tools.map((t) => t.name)).toEqual(["Ollama"]);

  // ~/.ollama is a hidden folder of the home: allowed because a Recipe names it exactly.
  const [out] = await clean(quiet, [join(sys.home, ".ollama/models")], true);
  expect(out.ok).toBe(true);
  // Its parent is not a Recipe: refused.
  const [refused] = await clean(quiet, [join(sys.home, ".ollama")], true);
  expect(refused.ok).toBe(false);
});
