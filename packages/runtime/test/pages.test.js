// One port (src/http/PageServer.ts; docs/start-without-building.md): the runtime serves the
// application's API, its own routes and its pages. Here the built pages (production); in development
// Vite serves them inside the runtime (proven by an application's browser tests).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Application } from "../src/app/Application.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const req = "specs/requirements/capabilities/people";
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const design = {
  type: "capability-design", capability: "people", realizes: `${req}/overview.md`,
  entities: { Person: {
    realizes: `${req}/person/person.md`, title: "Person", plural: "People", description: "Someone.", storage: { table: "people" },
    attributes: { id, name: { title: "Name", businessType: "string", column: "name", type: "text", nullable: false } },
    relationships: {}, label: ["name"], states: null,
    operations: { create: { inputs: ["name"], outputs: "record" }, read: { inputs: [], outputs: "record" } },
  } },
  rules: {}, useCases: {}, pages: {},
};

function project(env) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pages-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "people"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "people", "design.json"), JSON.stringify(design));
  const frontend = path.join(root, "app", "frontend");
  fs.mkdirSync(path.join(frontend, "src"), { recursive: true });
  fs.writeFileSync(path.join(frontend, "index.html"), "<!doctype html><title>source</title>");
  fs.writeFileSync(path.join(frontend, "src", "main.ts"), "export {};");
  fs.mkdirSync(path.join(frontend, "dist", "assets"), { recursive: true });
  fs.writeFileSync(path.join(frontend, "dist", "index.html"), "<!doctype html><title>built</title>");
  fs.writeFileSync(path.join(frontend, "dist", "assets", "app.js"), "console.log('app')");
  // Built after the sources: not stale, so nothing is rebuilt (and no Vite is needed).
  const later = new Date(Date.now() + 60_000);
  for (const f of ["index.html", "assets/app.js"]) fs.utimesSync(path.join(frontend, "dist", f), later, later);
  fs.writeFileSync(path.join(root, ".env"), Object.entries({ AUTH_MODE: "none", MDE_LOG_LEVEL: "error", NODE_ENV: "production", ...env }).map(([k, v]) => `${k}=${v}`).join("\n"));
  return root;
}

async function serve(t, AppClass, env = {}) {
  const app = new AppClass({ project: project(env), port: 0, env: {} });
  await app.start();
  t.after(() => app.stop());
  const base = `http://127.0.0.1:${app.port}`;
  return async (p, init) => { const r = await fetch(base + p, init); return { status: r.status, type: r.headers.get("content-type") ?? "", body: await r.text() }; };
}

test("one port: the API, the application's own routes, and the built pages", async (t) => {
  class People extends Application {
    async handleRequest(req, res) {
      if (req.url !== "/hello") return false;
      res.writeHead(200, { "content-type": "text/plain" }); res.end("hello from the application");
      return true;
    }
  }
  const get = await serve(t, People);
  const api = await get("/api/Person", { headers: { "x-role": "clerk" } });
  assert.equal(api.status, 200);
  assert.deepEqual(JSON.parse(api.body), [], "the runtime's API keeps its paths");
  assert.equal((await get("/hello")).body, "hello from the application", "the application's own route, before the pages");
  const page = await get("/");
  assert.match(page.body, /built/);
  assert.match(page.type, /text\/html/);
  assert.match((await get("/people/123")).body, /built/, "a page the browser routes: index.html");
  const asset = await get("/assets/app.js");
  assert.equal(asset.body, "console.log('app')");
  assert.match(asset.type, /javascript/);
  assert.match((await get("/../../.env")).body, /built/, "nothing outside the build: the path stays inside it");
  assert.equal((await get("/api/Nobody", { headers: { "x-role": "clerk" } })).status, 404, "an unknown API path is the API's 404, not a page");
});

test("MDE_SERVE_PAGES=false: the API alone", async (t) => {
  const get = await serve(t, Application, { MDE_SERVE_PAGES: "false" });
  assert.equal((await get("/api/Person", { headers: { "x-role": "clerk" } })).status, 200);
  const page = await get("/people");
  assert.equal(page.status, 404);
  assert.doesNotMatch(page.body, /built/);
});
