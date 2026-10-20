// Authentication on the runtime's own server (docs/authentication.md): the user-account Feature
// giving each record that is a person its user, logging in, the principal's roles against the
// Authorization, the administrator, and the Workbench's bypass token.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startRuntime } from "../src/http/server.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const text = (title) => ({ title, businessType: "string", column: title.toLowerCase(), type: "text", nullable: true });
const design = {
  type: "capability-design", capability: "people", realizes: "specs/requirements/capabilities/people/overview.md",
  entities: {
    Person: {
      realizes: "specs/requirements/capabilities/people/person/person.md", title: "Person", plural: "People", description: "Someone who logs in.",
      storage: { table: "people" },
      attributes: { id, name: { ...text("Name"), nullable: false }, email: text("Email") },
      relationships: {}, label: ["name"], states: null,
      features: { "user-account": { email: "email", name: "name", roles: ["person"] } },
      operations: {
        create: { inputs: ["name", "email"], outputs: "record" },
        read: { inputs: [], outputs: "record" },
        update: { inputs: ["name", "email"], outputs: "record" },
        delete: { inputs: [], outputs: "none" },
      },
    },
  },
  rules: {}, useCases: {}, pages: {},
};

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "auth-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "people"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "people", "design.json"), JSON.stringify(design));
  fs.writeFileSync(path.join(root, "specs", "design", "authorization.json"), JSON.stringify({
    roles: { person: { title: "Person" }, clerk: { title: "Clerk" }, admin: { title: "Administrator" } },
    Person: { create: ["clerk", "admin"], read: ["person", "clerk", "admin"], update: ["clerk", "admin"], delete: ["admin"] },
  }));
  fs.mkdirSync(path.join(root, "app", "data"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "data", "seed.json"), JSON.stringify({
    Person: [{ id: "00000000-0000-4000-8000-000000000001", name: "Ada", email: "Ada@example.com" }],
    $users: [{ email: "admin@example.com", name: "Admin", roles: ["admin"], password: "admin-password" }],
  }));
  fs.writeFileSync(path.join(root, ".env"), ["AUTH_SECRET=" + "t".repeat(40), "AUTH_BYPASS=1", "NODE_ENV=development", "AUTH_ADMIN_ROLE=admin", "MDE_LOG_LEVEL=error"].join("\n"));
  return root;
}

async function start(t) {
  const root = project();
  const { server, stop } = await startRuntime({ project: root, port: 0 });
  t.after(stop);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { cookie, body, headers = {} } = {}) => {
    const res = await fetch(base + url, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const raw = await res.text();
    return { status: res.status, body: raw ? JSON.parse(raw) : undefined, cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
  return { root, call };
}

test("auth on the runtime: records that are people log in, with their roles", async (t) => {
  const { root, call } = await start(t);
  assert.equal((await call("GET", "/health")).body.auth, "local");
  assert.equal((await call("GET", "/api/Person")).status, 401, "no one logged in");

  // The seeded Person has a user, with the mapping's role; the seed's administrator too.
  const users = (await call("GET", "/auth/users")).body;
  assert.deepEqual(users.map((u) => [u.email, u.roles]).sort(), [["ada@example.com", ["person"]], ["admin@example.com", ["admin"]]]);

  // The bypass logs Ada in without a password: a real session, her roles.
  const ada = (await call("POST", "/auth/login-as", { body: { userId: users.find((u) => u.name === "Ada").id } })).cookie;
  assert.equal((await call("GET", "/api/Person", { cookie: ada })).status, 200);
  assert.equal((await call("POST", "/api/Person", { cookie: ada, body: { name: "Eve", email: "eve@example.com" } })).status, 403, "a person may not create");

  // The administrator logs in with a password, creates a Person: the new record gets its user.
  assert.equal((await call("POST", "/auth/login", { body: { email: "admin@example.com", password: "wrong-password" } })).status, 401);
  const admin = (await call("POST", "/auth/login", { body: { email: "admin@example.com", password: "admin-password" } })).cookie;
  const grace = (await call("POST", "/api/Person", { cookie: admin, body: { name: "Grace", email: "grace@example.com" } })).body;
  const graceUser = (await call("GET", "/auth/users", { cookie: admin })).body.find((u) => u.email === "grace@example.com");
  assert.deepEqual(graceUser.links, [{ entity: "Person", id: grace.id, roles: ["person"], active: true }]);

  // A changed email moves the link; a deleted record's link is kept, inactive.
  await call("PATCH", `/api/Person/${grace.id}`, { cookie: admin, body: { email: "grace@new.example.com" } });
  const afterChange = (await call("GET", "/auth/users", { cookie: admin })).body;
  assert.equal(afterChange.find((u) => u.email === "grace@example.com").links.length, 0);
  assert.equal(afterChange.find((u) => u.email === "grace@new.example.com").links[0].id, grace.id);
  assert.equal((await call("DELETE", `/api/Person/${grace.id}`, { cookie: admin })).status, 204);
  assert.equal((await call("GET", "/auth/users", { cookie: admin })).body.find((u) => u.email === "grace@new.example.com").links[0].active, false);

  // The administrator gives Ada the clerk role: her session now holds it.
  const adaId = users.find((u) => u.name === "Ada").id;
  assert.deepEqual((await call("PATCH", `/auth/users/${adaId}`, { cookie: admin, body: { roles: ["clerk"] } })).body.roles, ["clerk"], "her own roles");
  assert.deepEqual((await call("GET", "/auth/me", { cookie: ada })).body.roles.sort(), ["clerk", "person"], "her session holds her own and her record's");
  assert.equal((await call("POST", "/api/Person", { cookie: ada, body: { name: "Eve", email: "eve@example.com" } })).status, 201, "any one role granting is enough");
  assert.equal((await call("PATCH", `/auth/users/${adaId}`, { cookie: ada, body: { roles: [] } })).status, 403, "only the administrator manages users");

  // The users are kept with the records.
  const data = JSON.parse(fs.readFileSync(path.join(root, "app", "data", "data.json"), "utf8"));
  assert.equal(Object.keys(data.documents.users).length, 5, "Ada, the administrator, Grace by her old and her new email, Eve");
  assert.equal(JSON.stringify(data.documents.users).includes("admin-password"), false, "never the password itself");
});

test("auth on the runtime: the bypass header works only with the Workbench's token", async (t) => {
  const { root, call } = await start(t);
  assert.equal((await call("GET", "/api/Person", { headers: { "x-mde-bypass-authorization": "1", "x-role": "admin" } })).status, 401);
  const token = fs.readFileSync(path.join(root, "app", "logs", ".runtime-token"), "utf8");
  const bypassed = await call("GET", "/api/Person", { headers: { "x-mde-bypass-authorization": token } });
  assert.equal(bypassed.status, 200);
  assert.equal(bypassed.body.length, 1);
});
