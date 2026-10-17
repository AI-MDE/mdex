// Runs an application's scenarios (Gherkin, in the steps of ./steps.ts) against its runtime, and
// reports them as Cucumber JSON, which `mde verify` reads.
//
// Each run loads the application's model once, with its Entity Classes. Each scenario starts from an
// empty store, so scenarios never depend on each other or on the developer's data:
//   json      an in-memory JSON store
//   postgres  a database made for the run (`<DB_NAME>_scenarios_<n>`), created from the
//             application's own migrations, emptied before each scenario, dropped after the run
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import pg from "pg";
import { loadApplication } from "../meta/load.ts";
import { JsonStore } from "../store/json-store.ts";
import { PostgresStore, connectionFrom } from "../store/postgres-store.ts";
import { runtimeEnvironmentOf } from "../services/environment.ts";
import { createEngine } from "../engine/engine.ts";
import { createRoutes } from "../http/routes.ts";
import { parseFeature, type Feature, type Step } from "./gherkin.ts";
import { STEPS } from "./steps.ts";
import { World } from "./world.ts";

export type Persistence = "json" | "postgres";
export type RunOptions = {
  project: string;
  /** The folder of the feature files; default <project>/app/tests/features. */
  features?: string;
  persistence?: Persistence;
  /** The Method folder, when the application has no Method copy of its own. */
  methodDir?: string;
  /** The application's SQL migrations, applied in name order to a run's database; default <project>/app/migrations. */
  migrations?: string;
};

type Status = "passed" | "failed" | "skipped" | "undefined";
type CucumberStep = { keyword: string; name: string; line: number; result: { status: Status; duration: number; error_message?: string } };
type CucumberElement = { keyword: string; type: "scenario"; name: string; line: number; tags: { name: string }[]; steps: CucumberStep[] };
export type CucumberFeature = { uri: string; keyword: "Feature"; name: string; line: number; tags: { name: string }[]; elements: CucumberElement[] };

function featureFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? featureFiles(p) : e.name.endsWith(".feature") ? [p] : [];
  }).sort();
}

/** The database a postgres run uses: created from the migrations, with an `empty()` before each scenario and a `drop()` after the run. */
async function scenarioDatabase(environment: Record<string, string | undefined>, migrations: string, tables: string[]) {
  const base = connectionFrom(environment);
  const name = `${environment.DB_NAME || "mde"}_scenarios_${process.pid}`;
  const admin = new pg.Client({ ...base, connectionString: undefined, database: "postgres" });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${name}"`);
  await admin.query(`CREATE DATABASE "${name}"`);
  const connection = { ...base, connectionString: undefined, database: name };
  const client = new pg.Client(connection);
  await client.connect();
  for (const file of fs.existsSync(migrations) ? fs.readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort() : []) {
    await client.query(fs.readFileSync(path.join(migrations, file), "utf8"));
  }
  await client.end();
  return {
    connection,
    async empty() {
      const cleaner = new pg.Client(connection);
      await cleaner.connect();
      await cleaner.query(`TRUNCATE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`);
      await cleaner.query("DROP TABLE IF EXISTS mde_history");
      await cleaner.end();
    },
    async drop() { await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`); await admin.end(); },
  };
}

/** Runs the scenarios; returns the Cucumber JSON features and the counts. */
export async function runScenarios(options: RunOptions) {
  const project = path.resolve(options.project);
  const persistence = options.persistence ?? "json";
  const files = featureFiles(options.features ?? path.join(project, "app", "tests", "features"));
  const environment = runtimeEnvironmentOf(project);
  const model = await loadApplication(path.join(project, "specs"), { methodDir: options.methodDir });
  const { entities } = model;
  const tables = [...entities.values()].map((e: any) => e.design?.storage?.table).filter(Boolean);
  const db = persistence === "postgres" ? await scenarioDatabase(environment, options.migrations ?? path.join(project, "app", "migrations"), tables) : null;
  const pgStore = db ? new PostgresStore({ entities }, db.connection) : null;

  // One HTTP server for the run; each scenario puts its own runtime behind it.
  let handle: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void> = async (_req, res) => { res.writeHead(503); res.end(); };
  const server = http.createServer((req, res) => { void handle(req, res); });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const entityFromPath = (segment: string) => {
    const wanted = decodeURIComponent(segment || "").toLowerCase();
    return [...entities.keys()].find((n) => n.toLowerCase() === wanted || `${n.toLowerCase()}s` === wanted);
  };

  // The runtime's log for the run: each request, refusal and rule, beside the report.
  const logFile = path.join(project, "evidence", "tests", "logs", "scenarios.log");
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const report: CucumberFeature[] = [];
  let passed = 0, failed = 0;
  try {
    for (const file of files) {
      const feature: Feature = parseFeature(fs.readFileSync(file, "utf8"), path.relative(project, file).split(path.sep).join("/"));
      const elements: CucumberElement[] = [];
      for (const scenario of feature.scenarios) {
        const store = pgStore ?? new JsonStore({ entities });
        if (db) await db.empty();
        const engine = createEngine({ entities, useCases: model.useCases, store });
        handle = createRoutes({ engine, entityFromPath, modelObject: () => Object.fromEntries(entities), runtimeLogFile: logFile } as Parameters<typeof createRoutes>[0]);
        const world = new World(model, engine as any, store, base);
        const steps: CucumberStep[] = [];
        let failing = false;
        for (const step of [...(feature.background?.steps ?? []), ...scenario.steps] as Step[]) {
          const started = process.hrtime.bigint();
          const entry: CucumberStep = { keyword: `${step.keyword} `, name: step.text, line: step.line, result: { status: "skipped", duration: 0 } };
          if (!failing) {
            const found = STEPS.map((d) => ({ d, m: step.text.match(d.pattern) })).find((x) => x.m);
            if (!found) { entry.result = { status: "undefined", duration: 0, error_message: `no step says "${step.text}"` }; failing = true; }
            else {
              try { await found.d.run(world, found.m!, step); entry.result = { status: "passed", duration: Number(process.hrtime.bigint() - started) }; }
              catch (error) { entry.result = { status: "failed", duration: Number(process.hrtime.bigint() - started), error_message: (error as Error).message }; failing = true; }
            }
          }
          steps.push(entry);
        }
        if (failing) failed++; else passed++;
        elements.push({ keyword: "Scenario", type: "scenario", name: persistence === "json" ? scenario.name : `${scenario.name} [${persistence}]`, line: scenario.line, tags: scenario.tags.map((name) => ({ name })), steps });
      }
      report.push({ uri: feature.uri, keyword: "Feature", name: feature.name, line: feature.line, tags: feature.tags.map((name) => ({ name })), elements });
    }
  } finally {
    server.close();
    await pgStore?.close();
    await db?.drop();
  }
  return { persistence, features: report, passed, failed };
}

/**
 * Merges runs (json, then postgres) into one Cucumber report: a scenario's elements from each run
 * side by side, so a scenario passes only when it passes on every store.
 */
export function mergeReports(runs: { features: CucumberFeature[] }[]): CucumberFeature[] {
  const byUri = new Map<string, CucumberFeature>();
  for (const run of runs) for (const f of run.features) {
    const existing = byUri.get(f.uri);
    if (existing) existing.elements.push(...f.elements); else byUri.set(f.uri, { ...f, elements: [...f.elements] });
  }
  return [...byUri.values()];
}
