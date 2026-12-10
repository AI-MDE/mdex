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
import { JsonStore } from "../store/JsonStore.ts";
import { PostgresStore, connectionFrom } from "../store/PostgresStore.ts";
import { runtimeEnvironmentOf, readEnvFile } from "../services/environment.ts";
import { pathToFileURL } from "node:url";
import { createEngine } from "../engine/Engine.ts";
import { createRoutes } from "../http/routes.ts";
import { parseFeature, type Feature, type Step } from "./gherkin.ts";
import { STEPS, type StepDefinition } from "./steps.ts";
import { pageAt } from "./browser.ts";
import { World } from "./world.ts";
import { measureCoverage, type ScenarioOutcome } from "./coverage.ts";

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
  /** The application's built pages, for browser scenarios (@e2e); default <project>/app/frontend/dist, served at .env's BASE_PATH. */
  pages?: string;
};

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** The application's own steps (app/tests/steps.mjs, .js or .ts), tried before the generic ones. */
async function ownSteps(project: string): Promise<StepDefinition[]> {
  const file = ["steps.mjs", "steps.js", "steps.ts"].map((f) => path.join(project, "app", "tests", f)).find((f) => fs.existsSync(f));
  if (!file) return [];
  const module = await import(pathToFileURL(file).href);
  return (module.steps ?? module.default ?? []) as StepDefinition[];
}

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
      // MDX's own tables (the users, the history, the events), emptied too: the store made them once, and keeps them.
      const own = (await cleaner.query("SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename LIKE 'mde\\_%' AND tablename <> 'mde_migrations'")).rows.map((r) => `"${r.tablename}"`);
      if (own.length) await cleaner.query(`TRUNCATE ${own.join(", ")} CASCADE`);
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

  // One HTTP server for the run, as the application serves itself: its pages at BASE_PATH (with the
  // config.json that points them at this runtime) and the runtime's API, on one origin. Each scenario
  // puts its own runtime behind it, and every API call is recorded for the scenario's world.
  const basePath = ((readEnvFile(path.join(project, ".env")).BASE_PATH || "/").replace(/\/?$/, "/"));
  const pagesDir = options.pages ?? path.join(project, "app", "frontend", "dist");
  let handle: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void> = async (_req, res) => { res.writeHead(503); res.end(); };
  let world: World | undefined;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (basePath !== "/" && url.pathname.startsWith(basePath) || basePath === "/" && !/^\/(api|model|use-cases|history|capabilities)(\/|$)/.test(url.pathname)) {
      const rel = decodeURIComponent(url.pathname.slice(basePath.length));
      if (rel === "config.json") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ source: "runtime", runtime: base, project })); return; }
      const file = path.resolve(pagesDir, rel);
      const page = rel && file.startsWith(pagesDir) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(pagesDir, "index.html");
      if (!fs.existsSync(page)) { res.writeHead(404); res.end("the application's pages are not built"); return; }
      res.writeHead(200, { "content-type": TYPES[path.extname(page)] || "application/octet-stream" }); res.end(fs.readFileSync(page)); return;
    }
    // The answer, recorded: the operation performed and, for a refusal, the rule.
    const chunks: Buffer[] = [];
    const end = res.end.bind(res);
    (res as any).end = (chunk?: any, ...rest: any[]) => {
      if (chunk) chunks.push(Buffer.from(chunk));
      let body: any = null; try { body = JSON.parse(Buffer.concat(chunks).toString() || "null"); } catch { /* not JSON */ }
      world?.record(req.method || "GET", url.pathname, res.statusCode, body);
      return end(chunk, ...rest);
    };
    void handle(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const steps = [...(await ownSteps(project)), ...STEPS];
  let browser: any;   // launched for the first @e2e scenario
  const shotsRoot = path.join(project, "evidence", "tests", "screenshots", "e2e");
  const storyboard: string[] = [];
  const entityFromPath = (segment: string) => {
    const wanted = decodeURIComponent(segment || "").toLowerCase();
    return [...entities.keys()].find((n) => n.toLowerCase() === wanted || `${n.toLowerCase()}s` === wanted);
  };

  // The runtime's log for the run: each request, refusal and rule, beside the report.
  const logFile = path.join(project, "evidence", "tests", "logs", "scenarios.log");
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const report: CucumberFeature[] = [];
  const outcomes: ScenarioOutcome[] = [];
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
        world = new World(model, engine as any, store, base);
        const e2e = scenario.tags.includes("@e2e");
        let context: any;
        if (e2e) {
          // The browser, as a person uses the application; screenshots after each When, and at the end.
          browser ??= await (await import("playwright")).chromium.launch();
          context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
          const page = await context.newPage();
          world.ui = { page, origin: base, basePath, signedInAs: null, pagesUsed: new Set() };
          page.on("framenavigated", (frame: any) => { if (frame === page.mainFrame()) { const at = pageAt(world!, new URL(frame.url()).pathname); if (at) world!.ui!.pagesUsed.add(at); } });
        }
        const shots = path.join(shotsRoot, slug(feature.name), slug(scenario.name));
        if (e2e) fs.rmSync(shots, { recursive: true, force: true });
        let shot = 0;
        const snap = async (name: string) => {
          if (!world!.ui) return null;
          fs.mkdirSync(shots, { recursive: true });
          const file = path.join(shots, `${String(++shot).padStart(2, "0")}-${slug(name)}.png`);
          // A When may have just started a navigation: the page settles first, and a screenshot taken
          // mid-navigation is tried once more. One that still fails is said, never linked.
          const page = world!.ui.page;
          const take = async () => {
            await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => undefined);
            await page.screenshot({ path: file, fullPage: true, timeout: 15_000 });
          };
          try { await take(); }
          catch {
            try { await page.waitForTimeout(500); await take(); }
            catch (error) { console.warn(`[scenarios] no screenshot after "${name}": ${(error as Error).message}`); return null; }
          }
          return path.relative(path.join(project, "evidence", "tests"), file).split(path.sep).join("/");
        };
        const board: string[] = [`## ${scenario.name}`, "", `${feature.uri}:${scenario.line} · ${scenario.tags.join(" ")}`, ""];
        const results: CucumberStep[] = [];
        let failing = false;
        for (const step of [...(feature.background?.steps ?? []), ...scenario.steps] as Step[]) {
          const started = process.hrtime.bigint();
          const entry: CucumberStep = { keyword: `${step.keyword} `, name: step.text, line: step.line, result: { status: "skipped", duration: 0 } };
          if (!failing) {
            const found = steps.map((d) => ({ d, m: step.text.match(d.pattern) })).find((x) => x.m);
            if (!found) { entry.result = { status: "undefined", duration: 0, error_message: `no step says "${step.text}"` }; failing = true; }
            else {
              try { await found.d.run(world!, found.m!, step); entry.result = { status: "passed", duration: Number(process.hrtime.bigint() - started) }; }
              catch (error) { entry.result = { status: "failed", duration: Number(process.hrtime.bigint() - started), error_message: (error as Error).message }; failing = true; }
            }
            if (e2e && (step.keyword === "When" || entry.result.status !== "passed")) {
              const image = await snap(step.text);
              board.push(`- ${entry.result.status === "passed" ? "✔" : "✖"} **${step.keyword}** ${step.text}${entry.result.error_message ? `  \n  _${entry.result.error_message}_` : ""}`, ...(image ? ["", `  ![${step.text}](${image})`, ""] : []));
            } else if (e2e) board.push(`- ${entry.result.status === "passed" ? "✔" : entry.result.status === "skipped" ? "–" : "✖"} **${step.keyword}** ${step.text}`);
          }
          results.push(entry);
        }
        if (e2e) {
          const image = await snap("end");
          board.push("", `Result: **${failing ? "failed" : "passed"}**`, ...(image ? ["", `![the end](${image})`] : []), "");
          storyboard.push(...board);
          await context.close();
        }
        if (failing) failed++; else passed++;
        outcomes.push({ uri: feature.uri, line: scenario.line, name: scenario.name, tags: scenario.tags, passed: !failing, performed: world.performed, browser: e2e, pages: e2e ? [...world.ui!.pagesUsed] : [] });
        elements.push({ keyword: "Scenario", type: "scenario", name: persistence === "json" ? scenario.name : `${scenario.name} [${persistence}]`, line: scenario.line, tags: scenario.tags.map((name) => ({ name })), steps: results });
      }
      report.push({ uri: feature.uri, keyword: "Feature", name: feature.name, line: feature.line, tags: feature.tags.map((name) => ({ name })), elements });
    }
    // The browser scenarios' storyboard: each step, with the screenshot taken after it.
    if (storyboard.length) {
      const e2eReport = path.join(project, "evidence", "tests", "e2e.md");
      fs.writeFileSync(e2eReport, [`# End-to-end scenarios (${persistence})`, "", ...storyboard].join("\n"));
    }
  } finally {
    await browser?.close();
    server.close();
    await pgStore?.close();
    await db?.drop();
  }
  return { persistence, features: report, passed, failed, coverage: measureCoverage(model, outcomes) };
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
