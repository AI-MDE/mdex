#!/usr/bin/env node
// mdex-scenarios [project] [--persistence json|postgres|both] [--features <dir>] [--report <file>] [--method <dir>]
//
// Runs the application's scenarios against its runtime, on each store asked for (default: both
// when the application's .env names a database, else json), writes one Cucumber JSON report
// (default <project>/evidence/tests/scenarios.json, where `mde verify` reads it), prints each
// failure, and exits 1 when any scenario failed.
import fs from "node:fs";
import path from "node:path";
import { runScenarios, mergeReports, type Persistence } from "./testing.ts";
import { runtimeEnvironmentOf } from "./src/services/environment.ts";

const args = process.argv.slice(2);
const option = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const asked = option("persistence");
const features = option("features");
const methodDir = option("method");
const reportOption = option("report");
const project = path.resolve(args[0] || process.cwd());

const environment = runtimeEnvironmentOf(project);
const stores: Persistence[] = asked === "both" ? ["json", "postgres"] : asked ? [asked as Persistence]
  : environment.DB_NAME || environment.DATABASE_URL ? ["json", "postgres"] : ["json"];

const runs = [];
for (const persistence of stores) {
  const run = await runScenarios({ project, persistence, features: features && path.resolve(features), methodDir: methodDir && path.resolve(methodDir) });
  runs.push(run);
  console.log(`${persistence}: ${run.passed} passed, ${run.failed} failed`);
  for (const f of run.features) for (const el of f.elements) {
    const bad = el.steps.find((s) => s.result.status === "failed" || s.result.status === "undefined");
    if (bad) console.log(`  ✖ ${f.uri}:${el.line} ${el.name}\n      ${bad.keyword}${bad.name}\n      ${bad.result.error_message}`);
  }
}
const report = reportOption ? path.resolve(reportOption) : path.join(project, "evidence", "tests", "scenarios.json");
fs.mkdirSync(path.dirname(report), { recursive: true });
fs.writeFileSync(report, JSON.stringify(mergeReports(runs), null, 2));
console.log(`report: ${path.relative(project, report)}`);
process.exitCode = runs.some((r) => r.failed) ? 1 : 0;
