/**
 * Marmotte as a library, for scripts and agents that would rather write code than call tools
 * one at a time ("code mode"):
 *
 *   import { Engine, nodeSys } from "marmotte-cli";
 *   const engine = new Engine(nodeSys());
 *   const { awake, ai } = await engine.overview(["/Users/me/dev"]);
 *
 * `Engine` is the same engine the app runs. Every removal checks its target again first.
 */
export { Engine } from "../../src/core/engine";
export type { AiOverview, Overview, ProjectView, SleepPlan } from "../../src/core/engine";
export { aiReport } from "../../src/core/ai";
export type { AiConversations, AiReport, AiTool, AiVersion } from "../../src/core/ai";
export { scanCaches } from "../../src/core/scan";
export type { Finding } from "../../src/core/scan";
export type { SleepRecord, WakeCommand } from "../../src/core/sleep";
export type { Sys } from "../../src/core/sys";
export { appDataDir, nodeSys, osName } from "./node-sys";
export { idle } from "./show";
export { run, VERSION } from "./main";
