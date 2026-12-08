/**
 * Places Marmotte never touches, whatever a recipe says. Version managers and package managers
 * keep real installs there: the `node_modules` of a global npm package under ~/.nvm looks like a
 * project Leftover, but removing it breaks npm itself.
 */
import { path, type Sys } from "./sys";

/** Folder names never entered, anywhere. */
export const TOOL_DIRS = [
  ".nvm", ".fnm", ".volta", ".n", ".nodenv", ".rustup", ".cargo", ".pyenv", ".rbenv", ".asdf", ".sdkman",
  ".bun", ".deno", ".npm", ".pnpm-store", ".yarn", ".gradle", ".m2", ".cocoapods", ".pub-cache", ".dartServer",
  ".vscode", ".vscode-server", ".cursor", ".windsurf", ".config", ".docker", ".orbstack", ".colima", ".android",
];

/**
 * Is `p` inside a protected place? Every hidden folder right under the home folder (tools and
 * settings live there), every TOOL_DIRS folder, and every global install (`lib/node_modules`).
 */
export function isProtected(sys: Sys, p: string): boolean {
  const home = sys.home.replace(/\/$/, "");
  if (p.startsWith(home + "/")) {
    const first = p.slice(home.length + 1).split("/")[0];
    if (first.startsWith(".")) return true;
  }
  const parts = p.split("/");
  if (parts.some((s) => TOOL_DIRS.includes(s))) return true;
  return parts.some((s, i) => s === "lib" && parts[i + 1] === "node_modules");
}

/** Should the walk skip the folder `name` inside `dir`? */
export function skipWhileWalking(sys: Sys, dir: string, name: string): boolean {
  return TOOL_DIRS.includes(name) || (dir.replace(/\/$/, "") === sys.home.replace(/\/$/, "") && name.startsWith(".")) || isProtected(sys, path.join(dir, name));
}
