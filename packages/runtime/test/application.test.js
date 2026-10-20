// The Application (src/app/): the container, the settings, starting a project's application, the
// application-wide transaction hooks, and the Authorizer with own-records-only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Container } from "../src/app/Container.ts";
import { Config } from "../src/app/Config.ts";
import { Application, Component } from "../src/app/Application.ts";
import { GrantAuthorizer } from "../src/engine/GrantAuthorizer.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const SRC = (file) => pathToFileURL(fileURLToPath(new URL(`../src/${file}`, import.meta.url))).href;
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const text = (title) => ({ title, businessType: "string", column: title.toLowerCase(), type: "text", nullable: true });
const crud = {
  create: { inputs: [], outputs: "record" }, read: { inputs: [], outputs: "record" },
  update: { inputs: [], outputs: "record" }, delete: { inputs: [], outputs: "none" },
};
const design = {
  type: "capability-design", capability: "people", realizes: "specs/requirements/capabilities/people/overview.md",
  entities: {
    Person: {
      realizes: "specs/requirements/capabilities/people/person/person.md", title: "Person", plural: "People", description: "Someone who logs in.",
      storage: { table: "people" }, attributes: { id, name: { ...text("Name"), nullable: false }, email: text("Email") },
      relationships: {}, label: ["name"], states: null,
      features: { "user-account": { email: "email", name: "name", roles: ["person"] } }, operations: crud,
    },
    Assignment: {
      realizes: "specs/requirements/capabilities/people/person/assignment.md", title: "Assignment", plural: "Assignments", description: "Work given to someone.",
      storage: { table: "assignments" }, attributes: { id, title: { ...text("Title"), nullable: false } },
      relationships: { assigns: { title: "Person", column: "person_id", references: "Person", nullable: false, onDelete: "restrict" } },
      label: ["title"], states: null,
      features: { "own-records-only": { roles: ["person"] } }, operations: crud,
    },
  },
  rules: {}, useCases: {}, pages: {},
};
const ADA = "00000000-0000-4000-8000-000000000001", BOB = "00000000-0000-4000-8000-000000000002";

function project({ env = {}, appModule } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "app-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "people"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "people", "design.json"), JSON.stringify(design));
  fs.writeFileSync(path.join(root, "specs", "design", "authorization.json"), JSON.stringify({
    roles: { person: { title: "Person" }, admin: { title: "Administrator" } },
    Person: { create: ["admin"], read: ["person", "admin"], update: ["admin"], delete: ["admin"] },
    Assignment: { create: ["admin", "person"], read: ["person", "admin"], update: ["person", "admin"], delete: ["admin"] },
  }));
  fs.mkdirSync(path.join(root, "app", "data"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "data", "seed.json"), JSON.stringify({
    Person: [{ id: ADA, name: "Ada", email: "ada@example.com" }, { id: BOB, name: "Bob", email: "bob@example.com" }],
    Assignment: [{ title: "Ada's work", assigns: ADA }, { title: "Bob's work", assigns: BOB }],
    $users: [{ email: "admin@example.com", name: "Admin", roles: ["admin"], password: "admin-password" }],
  }));
  const settings = { AUTH_SECRET: "t".repeat(40), AUTH_BYPASS: "1", NODE_ENV: "development", AUTH_ADMIN_ROLE: "admin", MDE_LOG_LEVEL: "error", ...env };
  fs.writeFileSync(path.join(root, ".env"), Object.entries(settings).map(([k, v]) => `${k}=${v}`).join("\n"));
  if (appModule) { fs.mkdirSync(path.join(root, "app", "backend"), { recursive: true }); fs.writeFileSync(path.join(root, "app", "backend", "app.mjs"), appModule); }
  return root;
}

// ---- the container ----

test("container: a component is made once, on first use, and may be replaced before it is made", async () => {
  const c = new Container();
  let made = 0;
  c.provide("a", () => ++made).provide("b", async (c) => (await c.get("a")) * 10);
  assert.equal(await c.get("b"), 10);
  assert.equal(await c.get("a"), 1);
  assert.equal(made, 1, "made once");
  assert.equal(c.resolved("b"), 10);
  assert.throws(() => c.provide("a", () => 2), /already made/);
  c.provide("c", () => "first").provide("c", () => "replaced");
  assert.equal(await c.get("c"), "replaced");
});

test("container: a circle is an error naming it, and a missing component names who needed it", async () => {
  const c = new Container();
  c.provide("x", (c) => c.get("y")).provide("y", (c) => c.get("x"));
  await assert.rejects(c.get("x"), /circle: x → y → x/);
  c.provide("needs", (c) => c.get("nothing"));
  await assert.rejects(c.get("needs"), /No component "nothing" \(needed by needs\)/);
  assert.throws(() => new Container().resolved("z"), /not made yet/);
});

// ---- the settings ----

test("config: the .env over the environment, the Workbench's paths, the application's own settings; bad ones refused", () => {
  const root = project({ env: { MDE_RUNTIME_PORT: "4100", PAYROLL_URL: "https://payroll.example" } });
  const config = new Config(root, { env: { MDE_RUNTIME_PATHS: JSON.stringify({ dataFile: "/tmp/elsewhere.json" }), PAYROLL_URL: "from-process" } });
  assert.equal(config.port, 4100);
  assert.equal(config.get("PAYROLL_URL"), "https://payroll.example", "the .env wins");
  assert.equal(config.folders.dataFile, "/tmp/elsewhere.json");
  assert.equal(config.folders.seedFile, path.join(root, "app", "data", "seed.json"));
  assert.equal(config.persistence, "json");
  assert.equal(new Config(root, { port: 0, env: {} }).port, 0, "the caller's port wins");
  fs.appendFileSync(path.join(root, ".env"), "\nMDE_LOG_LEVEL=chatty");
  assert.throws(() => new Config(root, { env: {} }), /MDE_LOG_LEVEL/);
});

// ---- the application ----

async function started(t, app) {
  await app.start();
  t.after(() => app.stop());
  const base = `http://127.0.0.1:${app.port}`;
  const call = async (method, url, { cookie, body } = {}) => {
    const res = await fetch(base + url, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const raw = await res.text();
    return { status: res.status, body: raw ? JSON.parse(raw) : undefined, cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
  const users = (await call("GET", "/auth/users")).body;
  const as = async (name) => (await call("POST", "/auth/login-as", { body: { userId: users.find((u) => u.name === name).id } })).cookie;
  return { call, as };
}

test("application: a subclass replaces a component, starts, and its transaction hooks run first, for every transaction", async (t) => {
  const order = [];
  class Strict extends GrantAuthorizer {
    authorize(principal, entity, operation, record) {
      if (entity.name === "Assignment" && operation === "delete") return { allowed: false, reason: "Nobody deletes assignments here." };
      return super.authorize(principal, entity, operation, record);
    }
  }
  class MyApp extends Application {
    configure(c) { c.provide(Component.Authorizer, async (c) => new Strict((await c.get(Component.Model)).entities)); }
    async onStart() { order.push("started"); }
    async beforeTransaction(ctx) { order.push(`before ${ctx.operation}`); }
    async afterCommit(data) { order.push(`committed ${data.operations.length}`); }
  }
  const app = new MyApp({ project: project(), port: 0, env: {} });
  const { call, as } = await started(t, app);
  assert.equal(order[order.length - 1], "started");
  assert.ok(app.authorizer instanceof Strict);
  const admin = await as("Admin");
  const work = (await call("GET", "/api/Assignment", { cookie: admin })).body;
  order.length = 0;
  assert.equal((await call("PATCH", `/api/Assignment/${work[0].id}`, { cookie: admin, body: { title: "Renamed" } })).status, 200);
  assert.deepEqual(order, ["before Assignment.update", "committed 1"]);
  assert.equal((await call("DELETE", `/api/Assignment/${work[0].id}`, { cookie: admin })).status, 403, "the replaced authorizer decides");

  // The application's own transaction, as a principal.
  const created = await app.transaction({ id: "system", name: "System", roles: ["admin"] }, (ctx) => ctx.tx.run("Assignment", "create", { data: { title: "From the app", assigns: ADA } }));
  assert.equal(created.title, "From the app");
});

test("application: forProject runs app.ts's Application subclass, or a plain one with the module's Entity Classes", async () => {
  const withClass = project({ appModule: `import { Application } from "${SRC("app/Application.ts")}";\nexport class HR extends Application { marker = "hr"; }\n` });
  const app = await Application.forProject(withClass, { port: 0 });
  assert.equal(app.marker, "hr");
  const plain = project({ appModule: `export const entityClasses = {};\n` });
  const p = await Application.forProject(plain, { port: 0 });
  assert.equal(p.constructor, Application);
  assert.deepEqual(p.entityClasses, {});
  const none = await Application.forProject(project(), { port: 0 });
  assert.equal(none.constructor, Application);
});

// ---- the Authorizer: own-records-only ----

test("own-records-only: a person lists and reads only their own records, and cannot change another's; the administrator sees all", async (t) => {
  const app = new Application({ project: project(), port: 0, env: {} });
  const { call, as } = await started(t, app);
  const ada = await as("Ada"), admin = await as("Admin");
  const all = (await call("GET", "/api/Assignment", { cookie: admin })).body;
  assert.equal(all.length, 2, "the administrator is not limited");
  const mine = (await call("GET", "/api/Assignment", { cookie: ada })).body;
  assert.deepEqual(mine.map((a) => a.title), ["Ada's work"], "others-hidden: only her own is listed");
  const bobs = all.find((a) => a.assigns === BOB);
  assert.equal((await call("GET", `/api/Assignment/${bobs.id}`, { cookie: ada })).status, 404, "others-hidden: not readable by id");
  assert.equal((await call("PATCH", `/api/Assignment/${bobs.id}`, { cookie: ada, body: { title: "Mine now" } })).status, 403, "others-unchangeable");
  assert.equal((await call("PATCH", `/api/Assignment/${mine[0].id}`, { cookie: ada, body: { title: "Ada's, renamed" } })).status, 200, "own-visible and changeable");
  assert.equal((await call("POST", "/api/Assignment", { cookie: ada, body: { title: "For Bob", assigns: BOB } })).status, 403, "she cannot create one that is not hers");
  assert.equal((await call("POST", "/api/Assignment", { cookie: ada, body: { title: "For me", assigns: ADA } })).status, 201);
  assert.equal((await call("GET", `/history/Assignment/${bobs.id}`, { cookie: ada })).status, 403, "nor another's history");
});

test("own-records-only: an entity that applies it with nothing to own it by stops the start", () => {
  const entities = new Map([["Note", { name: "Note", key: "id", attributes: { id: { type: "uuid" } }, features: { "own-records-only": {} }, authorization: {} }]]);
  assert.throws(() => new GrantAuthorizer(entities), /nothing makes a record someone's own/);
  const wrong = new Map([["Note", { name: "Note", key: "id", attributes: { id: { type: "uuid" }, title: { type: "string" } }, features: { "own-records-only": { owner: "title" } }, authorization: {} }]]);
  assert.throws(() => new GrantAuthorizer(wrong), /owner "title" is not one of its references/);
});
