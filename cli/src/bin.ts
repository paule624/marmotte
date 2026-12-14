#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { nodeSys } from "./node-sys";
import { run } from "./main";

const io = {
  out: (text: string) => void process.stdout.write(text),
  err: (text: string) => void process.stderr.write(text),
  tty: !!process.stdin.isTTY && !!process.stderr.isTTY,
  cwd: process.cwd(),
  async confirm(question: string) {
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    const answer = await rl.question(`${question} [y/N] `);
    rl.close();
    return /^y(es)?$/i.test(answer.trim());
  },
};

// Running from a folder that is about to be put to sleep is fine: only its subfolders go.
process.exitCode = await run(process.argv.slice(2), nodeSys(), io);
