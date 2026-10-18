#!/usr/bin/env node
// mdex-scenarios [project] [--persistence json|postgres|both] [--features <dir>] [--report <file>] [--method <dir>]
// mdex-scenarios --steps      the phrases scenarios are written in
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

// --steps: the phrases scenarios are written in, one per line: what the AI reads, instead of a document.
if (args.includes("--steps")) {
  const { STEPS } = await import("./testing.ts");
  console.log("Steps (tables: columns are attribute names or titles; references by their record's label; roles by id or title).");
  console.log("Through the API; tagged @e2e, the same phrases run in a browser. Add your own in app/tests/steps.mjs (export const steps = [{ phrase, pattern, run }]).");
  for (const s of STEPS) console.log(`  ${s.phrase}`);
  console.log("Tags: @<entity>.<operation>  @<use-case>  @rule:<id>  @page:<page>  @refusal  @storage  @e2e");
  process.exit(0);
}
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
// What the scenarios cover of the model, from the first run (the stores run the same scenarios).
const coverage = runs[0]?.coverage;
if (coverage) {
  const line = (what: string, done: number, total: number, missing: string[]) => {
    console.log(`${what}: ${done} of ${total}`);
    for (const m of missing) console.log(`  · not covered: ${m}`);
  };
  console.log("");
  console.log("coverage of the model");
  line("operations performed through the API", coverage.operations.covered, coverage.operations.total, coverage.operations.missing);
  line("use cases proven", coverage.useCases.proven, coverage.useCases.total, coverage.useCases.missing);
  line("business rules proven (refused and held)", coverage.rules.proven, coverage.rules.total, coverage.rules.missing);
  if ("notMeasured" in coverage.pages) console.log(`pages used in the browser: not measured (${coverage.pages.notMeasured})`);
  else line("pages used in the browser", coverage.pages.used, coverage.pages.total, coverage.pages.missing);
  for (const p of coverage.problems) console.log(`  ✖ ${p}`);
  const file = path.join(project, "evidence", "tests", "coverage.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(coverage, null, 2));
}
const report = reportOption ? path.resolve(reportOption) : path.join(project, "evidence", "tests", "scenarios.json");
fs.mkdirSync(path.dirname(report), { recursive: true });
fs.writeFileSync(report, JSON.stringify(mergeReports(runs), null, 2));
console.log(`report: ${path.relative(project, report)}`);
process.exitCode = runs.some((r) => r.failed) ? 1 : 0;
