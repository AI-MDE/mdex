#!/usr/bin/env node
// `mdex-app <start|status|stop|restart|build|test|verify> [project]`: the App Runner (AppRunner.ts) from
// the command line. The project is the folder with mde.json, found from the current folder upward.
// An application's package.json names it for each command: "start": "mdex-app start", and so on.
import fs from "node:fs";
import path from "node:path";
import { AppRunner } from "./AppRunner.ts";

const ACTIONS = ["start", "status", "stop", "restart", "build", "test", "verify"] as const;
type Action = typeof ACTIONS[number];

function projectFrom(dir: string): string {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, "mde.json"))) return at;
    if (path.dirname(at) === at) return path.resolve(dir);
  }
}

async function main(argv: string[]): Promise<number> {
  const [action, project] = argv as [Action | undefined, string | undefined];
  if (!action || !ACTIONS.includes(action)) {
    console.error(`Usage: mdex-app <${ACTIONS.join("|")}> [project]`);
    return 2;
  }
  const runner = new AppRunner(project ? path.resolve(project) : projectFrom(process.cwd()));
  try {
    switch (action) {
      case "start": await runner.start(); return 0;
      case "restart": await runner.restart(); return 0;
      case "stop": await runner.stop(); return 0;
      case "status": { const s = await runner.status(); console.log(JSON.stringify(s, null, 2)); return s.status === "running" ? 0 : 1; }
      case "build": runner.build(); return 0;
      case "test": return runner.test() ? 0 : 1;
      case "verify": return (await runner.verify()) ? 0 : 1;
    }
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
