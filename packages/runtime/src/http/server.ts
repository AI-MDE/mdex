// Runtime import boundary: the runtime's own server. It runs one application from its model, on a
// port of its own, with no Workbench: the meta component loads the model (the design, or the
// requirements before there is one), the store the project's .env asks for holds the records (JSON
// or its PostgreSQL database), and the HTTP API serves them (src/http/routes.ts). The Workbench is a
// client like any other.
//
//   startRuntime({ project, port, host })   `mde runtime [project] --port <n>`
//
// Its log is the application's app/logs/runtime.log. Local origins (localhost, 127.0.0.1) may call it
// from a browser, with its session cookie; MDE_RUNTIME_ORIGINS (comma-separated, or *) replaces them.
//
// Authentication (docs/authentication.md) is the .env's AUTH_* settings: with AUTH_MODE=local (the
// default once an entity applies user-account) users log in, and the users are kept in the store.
// At start the users are brought up to date with the records and the seed's `$users`, and the
// Workbench's bypass token is written beside the log (.runtime-token), for the Workbench alone.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Auth, AuthSettings, type UserAccountMapping } from "@ai-mde/auth";
import type { Store } from "../store/Store.ts";
import { loadApplication } from "../meta/load.ts";
import { loadCapabilities } from "../meta/requirements/capability.ts";
import { createStore, persistenceMode } from "../store/index.ts";
import { runtimeEnvironmentOf } from "../services/environment.ts";
import { createEngine, loadSeed } from "../engine/index.ts";
import { createRoutes } from "./routes.ts";
import { setLogLevel } from "../services/logging.js";
import { RuntimeAuth } from "../auth/RuntimeAuth.ts";
import { RuntimeUserStore } from "../auth/RuntimeUserStore.ts";
import { UserAccountMappings } from "../auth/UserAccountMappings.ts";
import { UserAccountReconciler } from "../auth/UserAccountReconciler.ts";

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
function allowedOrigin(origin: string | undefined) {
  if (!origin) return null;
  const configured = (process.env.MDE_RUNTIME_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
  if (configured.includes("*")) return origin;
  return configured.includes(origin) || (!configured.length && LOCAL_ORIGIN.test(origin)) ? origin : null;
}

/**
 * The application's folders, from its mde.json: specs, and app (data, seed, log). A Workbench that
 * starts the runtime passes where it is configured to keep them (MDE_RUNTIME_PATHS, JSON: dataFile,
 * seedFile, logFile, entityDirs, useCaseDirs), which wins.
 */
function foldersOf(project: string) {
  const manifestFile = path.join(project, "mde.json");
  const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, "utf8")) : {};
  const specs = path.resolve(project, manifest.specs || "specs");
  const app = path.resolve(project, manifest.app || "app");
  const given = process.env.MDE_RUNTIME_PATHS ? JSON.parse(process.env.MDE_RUNTIME_PATHS) : {};
  return {
    specs, app,
    dataFile: given.dataFile || path.join(app, "data", "data.json"),
    seedFile: given.seedFile || path.join(app, "data", "seed.json"),
    logFile: given.logFile || path.join(app, "logs", "runtime.log"),
    entityDirs: given.entityDirs || undefined as string[] | undefined,
    useCaseDirs: given.useCaseDirs || undefined as string[] | undefined,
  };
}

export async function startRuntime({ project, port, host = "127.0.0.1", methodDir }: { project: string; port: number; host?: string; methodDir?: string }) {
  const folders = foldersOf(project);
  const environment = runtimeEnvironmentOf(project);
  const persistence = persistenceMode(environment);
  const logLevel = setLogLevel(environment.MDE_LOG_LEVEL);
  const model = await loadApplication(folders.specs, { entityDirs: folders.entityDirs, useCaseDirs: folders.useCaseDirs, methodDir });
  const { entities, useCases } = model;
  const store = createStore({ entities }, environment, folders.dataFile);
  const mappings = UserAccountMappings.all(entities);
  const settings = AuthSettings.fromEnvironment(environment, { usersMapped: mappings.length > 0 });
  const auth = new Auth({ settings, users: new RuntimeUserStore(store), knownRoles: () => [...model.roles.keys()] });
  const engine = createEngine({ entities, useCases, store, users: settings.local ? auth.provisioner : undefined });
  if (!store.load() && fs.existsSync(folders.seedFile)) await store.transaction(() => loadSeed(engine, folders.seedFile));
  fs.mkdirSync(path.dirname(folders.logFile), { recursive: true });
  if (settings.local) await prepareUsers(auth, store, mappings, folders.seedFile);
  const workbenchToken = writeWorkbenchToken(path.join(path.dirname(folders.logFile), ".runtime-token"));

  const entityFromPath = (segment: string) => {
    const wanted = decodeURIComponent(segment || "").toLowerCase();
    return [...entities.keys()].find((name) => name.toLowerCase() === wanted || `${name.toLowerCase()}s` === wanted);
  };
  const requirementsDir = path.join(folders.specs, "requirements");
  const handle = createRoutes({
    engine, entityFromPath, runtimeLogFile: folders.logFile, auth: new RuntimeAuth({ auth, workbenchToken }),
    modelObject: () => Object.fromEntries(entities),
    capabilities: () => fs.existsSync(requirementsDir) ? loadCapabilities(requirementsDir, entities.sourceFiles, project) : [],
  } as Parameters<typeof createRoutes>[0]);

  const server = http.createServer(async (req, res) => {
    const origin = allowedOrigin(req.headers.origin);
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-role, x-actor");
      // The session cookie travels with a page's `fetch(…, { credentials: "include" })`.
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    if (req.method === "OPTIONS") { res.writeHead(origin ? 204 : 403); res.end(); return; }
    // The project is this server's own: a client's ?folder= (which the Workbench needs) names nothing here.
    const url = new URL(req.url || "/", "http://localhost");
    if (url.searchParams.has("folder")) { url.searchParams.delete("folder"); req.url = url.pathname + url.search; }
    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ application: path.basename(project), project, status: "healthy", source: model.source, persistence, entities: entities.size, auth: settings.mode }));
      return;
    }
    await handle(req, res);
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(port, host, () => resolve()); });
  console.log(`MDE runtime for ${project} at http://${host}:${port} (model: ${model.source}, ${entities.size} entities; persistence: ${persistence}; auth: ${settings.mode}${settings.bypass ? " with bypass" : ""}; log: ${folders.logFile}, level ${logLevel})`);
  const stop = async () => { server.close(); await (store as { close?: () => Promise<void> }).close?.(); };
  process.once("SIGINT", () => { void stop().then(() => process.exit(0)); });
  process.once("SIGTERM", () => { void stop().then(() => process.exit(0)); });
  return { server, stop };
}

/**
 * The users, up to date before the first request: the seed's `$users` (people who are no record, an
 * administrator), created once; and a user for every record of an entity that applies user-account.
 */
async function prepareUsers(auth: Auth, store: Store, mappings: UserAccountMapping[], seedFile: string) {
  const seed = fs.existsSync(seedFile) ? JSON.parse(fs.readFileSync(seedFile, "utf8")) : {};
  if (Array.isArray(seed.$users)) await store.transaction(() => auth.seed.load(seed.$users));
  const { refused } = await new UserAccountReconciler({ store, provisioner: auth.provisioner, mappings }).reconcile();
  if (refused.length) console.warn(`[auth] ${refused.length} record${refused.length === 1 ? " has" : "s have"} no user:
  ${refused.slice(0, 20).join("
  ")}`);
}

/** A new token each start, readable by this user alone: the Workbench sends it to bypass Authorization. */
function writeWorkbenchToken(file: string) {
  const token = randomBytes(32).toString("base64url");
  fs.writeFileSync(file, token, { mode: 0o600 });
  return token;
}
