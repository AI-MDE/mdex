// The Share component's API (mde specs/design/framework/share-component.md): notes (private and shared, replies,
// resolve, author-only edit and delete, sent to the AI), messages to two people and read, a share's link, and
// `within-role`: a share grants nothing. On the JSON stack always; on PostgreSQL too when MDE_TEST_DATABASE_URL names
// a database the test may empty (its public schema is dropped and made again).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startRuntime } from "../src/http/server.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const PG = process.env.MDE_TEST_DATABASE_URL;
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const text = (title) => ({ title, businessType: "string", column: title.toLowerCase(), type: "text", nullable: true });
const design = {
  type: "capability-design", capability: "people", realizes: "specs/requirements/capabilities/people/overview.md",
  entities: {
    Person: {
      realizes: "specs/requirements/capabilities/people/person/person.md", title: "Person", plural: "People", description: "Someone on file.",
      storage: { table: "people" },
      attributes: { id, name: { ...text("Name"), nullable: false } },
      relationships: {}, label: ["name"], states: null,
      operations: {
        create: { inputs: ["name"], outputs: "record" },
        read: { inputs: [], outputs: "record" },
        update: { inputs: ["name"], outputs: "record" },
        delete: { inputs: [], outputs: "none" },
      },
    },
  },
  rules: {}, useCases: {}, pages: {},
};
const ADA_RECORD = "00000000-0000-4000-8000-000000000001";

function project({ postgres = false, catalog } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "share-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "people"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "people", "design.json"), JSON.stringify(design));
  // Only the clerk and the administrator may read a Person: the person role may not (within-role).
  fs.writeFileSync(path.join(root, "specs", "design", "authorization.json"), JSON.stringify({
    roles: { person: { title: "Person" }, clerk: { title: "Clerk" }, admin: { title: "Administrator" } },
    Person: { create: ["clerk", "admin"], read: ["clerk", "admin"], update: ["clerk", "admin"], delete: ["admin"] },
  }));
  if (catalog) fs.writeFileSync(path.join(root, "specs", "design", "catalog.json"), JSON.stringify(catalog));
  fs.mkdirSync(path.join(root, "app", "data"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "data", "seed.json"), JSON.stringify({
    Person: [{ id: ADA_RECORD, name: "Ada" }],
    $users: [
      { email: "admin@example.com", name: "Admin", roles: ["admin"], password: "admin-password" },
      { email: "clerk@example.com", name: "Clerk", roles: ["clerk"], password: "clerk-password" },
      { email: "pat@example.com", name: "Pat", roles: ["person"], password: "pat-password" },
    ],
  }));
  const env = ["AUTH_SECRET=" + "t".repeat(40), "NODE_ENV=development", "AUTH_ADMIN_ROLE=admin", "MDE_LOG_LEVEL=error"];
  if (postgres) {
    env.push("MDE_PERSISTENCE=postgres", `DATABASE_URL=${PG}`);
    fs.mkdirSync(path.join(root, "app", "migrations"), { recursive: true });
    fs.writeFileSync(path.join(root, "app", "migrations", "001-people.sql"), "CREATE TABLE people (id uuid PRIMARY KEY, name text NOT NULL);");
  }
  fs.writeFileSync(path.join(root, ".env"), env.join("\n"));
  return root;
}

async function emptyDatabase() {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: PG });
  await client.connect();
  try { await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"); } finally { await client.end(); }
}

async function start(t, options = {}) {
  if (options.postgres) await emptyDatabase();
  const root = project(options);
  const { server, stop } = await startRuntime({ project: root, port: 0 });
  t.after(stop);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { cookie, body } = {}) => {
    const res = await fetch(base + url, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const raw = await res.text();
    let parsed;
    try { parsed = raw ? JSON.parse(raw) : undefined; } catch { parsed = raw; }
    return { status: res.status, body: parsed, type: res.headers.get("content-type"), cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
  const login = async (email, password) => (await call("POST", "/auth/login", { body: { email, password } })).cookie;
  return { root, call, admin: await login("admin@example.com", "admin-password"), clerk: await login("clerk@example.com", "clerk-password"), pat: await login("pat@example.com", "pat-password") };
}

// A 1×1 PNG.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

for (const stack of PG ? ["json", "postgres"] : ["json"]) {
  test(`share (${stack}): notes private and shared, replies, resolve, author-only edit and delete`, async (t) => {
    const { root, call, admin, clerk, pat } = await start(t, { postgres: stack === "postgres" });
    assert.equal((await call("GET", "/api/annotations?page=people")).status, 401, "no one logged in");
    assert.deepEqual((await call("GET", "/api/share", { cookie: pat })).body, { logins: true, annotations: true, sharedNotes: true, messaging: true, sharing: true, agent: true });

    // A private note on an element, with a screenshot: its author's alone.
    const element = { id: "total", path: "main > section:nth-of-type(1)", text: "Total", tag: "td" };
    const mine = await call("POST", "/api/annotations", { cookie: clerk, body: { page: "people", element, text: "This total looks wrong", screenshot: PNG } });
    assert.equal(mine.status, 201);
    assert.equal(mine.body.shared, false);
    assert.equal(mine.body.status, "open");
    assert.deepEqual(mine.body.element, element);
    assert.equal(mine.body.comments[0].author.name, "Clerk");
    assert.ok(mine.body.correlationId, "it carries the request's correlation ID");
    assert.ok(fs.existsSync(path.join(root, "app", "data", "screenshots", mine.body.screenshot)), "the screenshot is a file beside the data");
    const image = await call("GET", `/api/annotations/${mine.body.id}/screenshot`, { cookie: clerk });
    assert.equal(image.status, 200);
    assert.equal(image.type, "image/png");
    assert.equal((await call("GET", "/api/annotations?page=people", { cookie: admin })).body.length, 0, "private: no one else sees it");
    assert.equal((await call("GET", `/api/annotations/${mine.body.id}/screenshot`, { cookie: admin })).status, 404);

    // Shared: everyone who may see the page sees it, replies, resolves.
    assert.equal((await call("PATCH", `/api/annotations/${mine.body.id}`, { cookie: admin, body: { shared: true } })).status, 404, "not shared yet: not the admin's to see");
    assert.equal((await call("PATCH", `/api/annotations/${mine.body.id}`, { cookie: clerk, body: { shared: true } })).body.shared, true);
    const seen = (await call("GET", "/api/annotations?page=people", { cookie: admin })).body;
    assert.deepEqual(seen.map((x) => x.id), [mine.body.id]);
    assert.equal((await call("PATCH", `/api/annotations/${mine.body.id}`, { cookie: admin, body: { shared: false } })).status, 403, "only its author makes it private");
    const replied = await call("POST", `/api/annotations/${mine.body.id}/comments`, { cookie: admin, body: { text: "Checked: it is right" } });
    assert.equal(replied.status, 201);
    assert.deepEqual(replied.body.comments.map((c) => [c.n, c.author.name]), [[1, "Clerk"], [2, "Admin"]]);
    assert.equal((await call("PATCH", `/api/annotations/${mine.body.id}`, { cookie: admin, body: { status: "resolved" } })).body.status, "resolved", "anyone who sees it resolves it");
    assert.equal((await call("GET", "/api/annotations?page=people", { cookie: clerk })).body.length, 0, "resolved threads are hidden");
    assert.equal((await call("GET", "/api/annotations?page=people&resolved=1", { cookie: clerk })).body.length, 1, "and shown again on a switch");
    assert.equal((await call("PATCH", `/api/annotations/${mine.body.id}`, { cookie: clerk, body: { status: "open" } })).body.status, "open", "reopened");

    // Only a comment's author edits or deletes it; the first comment deleted, the thread goes.
    assert.equal((await call("PATCH", `/api/annotations/${mine.body.id}/comments/2`, { cookie: clerk, body: { text: "No" } })).status, 403);
    assert.equal((await call("DELETE", `/api/annotations/${mine.body.id}/comments/2`, { cookie: clerk })).status, 403);
    assert.equal((await call("PATCH", `/api/annotations/${mine.body.id}/comments/2`, { cookie: admin, body: { text: "Checked twice" } })).body.comments[1].text, "Checked twice");
    assert.deepEqual((await call("DELETE", `/api/annotations/${mine.body.id}/comments/2`, { cookie: admin })).body.comments.map((c) => c.n), [1]);
    assert.equal((await call("DELETE", `/api/annotations/${mine.body.id}/comments/1`, { cookie: admin })).status, 403, "the admin sees the shared thread, but its first comment is the clerk's");
    assert.equal((await call("DELETE", `/api/annotations/${mine.body.id}/comments/1`, { cookie: clerk })).status, 204);
    assert.equal((await call("GET", `/api/annotations/${mine.body.id}`, { cookie: clerk })).status, 404, "the thread is gone");
    assert.ok(!fs.existsSync(path.join(root, "app", "data", "screenshots", mine.body.screenshot)), "with its screenshot");
  });

  test(`share (${stack}): a note on a record, for those who may read it; sent to the AI, its answer a reply`, async (t) => {
    const { root, call, admin, clerk, pat } = await start(t, { postgres: stack === "postgres" });
    assert.equal((await call("POST", "/api/annotations", { cookie: pat, body: { entity: "Person", id: ADA_RECORD, text: "Hi" } })).status, 403, "Pat may not read the record");
    const note = (await call("POST", "/api/annotations", { cookie: clerk, body: { page: "people", entity: "Person", id: ADA_RECORD, text: "Call her before Friday", shared: true } })).body;
    assert.deepEqual((await call("GET", `/api/annotations?entity=Person&id=${ADA_RECORD}`, { cookie: admin })).body.map((x) => x.id), [note.id]);
    assert.equal((await call("GET", `/api/annotations?entity=Person&id=${ADA_RECORD}`, { cookie: pat })).status, 403);
    assert.equal((await call("GET", `/api/annotations/${note.id}`, { cookie: pat })).status, 404, "a shared note on a record Pat can't read is not Pat's to see");

    const sent = await call("POST", `/api/annotations/${note.id}/agent`, { cookie: clerk });
    assert.equal(sent.status, 200);
    const file = path.join(root, "work", "notes", "page-annotations.jsonl");
    const handed = fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(handed.length, 1);
    assert.equal(handed[0].id, sent.body.agent.noteId);
    assert.equal(handed[0].pagePath, "people");
    assert.equal(handed[0].done, false);
    assert.match(handed[0].note, /Call her before Friday/);
    assert.deepEqual([handed[0].from.thread, handed[0].from.entity, handed[0].from.recordId], [note.id, "Person", ADA_RECORD]);
    assert.equal((await call("POST", `/api/annotations/${note.id}/agent`, { cookie: clerk })).status, 400, "with the AI already");

    // The agent marks it done and answers: the answer comes back as a reply, authored "AI", once.
    fs.writeFileSync(file, JSON.stringify({ ...handed[0], done: true, destination: "specs", answer: "Added a reminder rule." }) + "\n");
    const [thread] = (await call("GET", "/api/annotations?page=people", { cookie: clerk })).body;
    assert.deepEqual(thread.comments.map((c) => [c.author.name, c.text]), [["Clerk", "Call her before Friday"], ["AI", "Added a reminder rule."]]);
    assert.equal((await call("GET", "/api/annotations?page=people", { cookie: clerk })).body[0].comments.length, 2, "once");
  });

  test(`share (${stack}): a message to two people, read; a share's link opens only what the recipient's role allows`, async (t) => {
    const { call, admin, clerk, pat } = await start(t, { postgres: stack === "postgres" });
    const people = (await call("GET", "/api/people", { cookie: admin })).body;
    assert.deepEqual(people.map((p) => p.name), ["Admin", "Clerk", "Pat"]);
    assert.ok(people.every((p) => !("email" in p)), "no emails");
    assert.deepEqual((await call("GET", "/api/people?q=cl", { cookie: admin })).body.map((p) => p.name), ["Clerk"]);
    const idOf = (name) => people.find((p) => p.name === name).id;

    const message = await call("POST", "/api/messages", { cookie: admin, body: { to: [idOf("Clerk"), idOf("Pat")], text: "Team meeting at 10", about: { page: "people" } } });
    assert.equal(message.status, 201);
    assert.ok(message.body.correlationId);
    assert.equal((await call("POST", "/api/messages", { cookie: admin, body: { to: ["nobody"], text: "Hi" } })).status, 400);
    for (const cookie of [clerk, pat]) {
      const [got] = (await call("GET", "/api/messages?box=in", { cookie })).body;
      assert.equal(got.text, "Team meeting at 10");
      assert.equal(got.from.name, "Admin");
      assert.equal(got.readAt, null);
    }
    const read = await call("PATCH", `/api/messages/${message.body.id}`, { cookie: clerk, body: { read: true } });
    assert.ok(read.body.readAt);
    assert.ok((await call("GET", "/api/messages?box=in", { cookie: clerk })).body[0].readAt);
    assert.equal((await call("GET", "/api/messages?box=in", { cookie: pat })).body[0].readAt, null, "each recipient reads it for themselves");
    const [sent] = (await call("GET", "/api/messages?box=sent", { cookie: admin })).body;
    assert.deepEqual(sent.to.map((r) => [r.name, !!r.readAt]), [["Clerk", true], ["Pat", false]]);
    assert.equal((await call("PATCH", `/api/messages/${message.body.id}`, { cookie: admin, body: { read: true } })).status, 404, "not sent to the admin");

    // A share: a message with its link. Pat gets it, but Pat's role may not read the record.
    const link = `?page=people&person=${ADA_RECORD}`;
    assert.equal((await call("POST", "/api/messages", { cookie: admin, body: { to: [idOf("Pat")], link: "https://elsewhere.example/" } })).status, 400, "never a link to another site");
    const share = await call("POST", "/api/messages", { cookie: admin, body: { to: [idOf("Pat")], link, about: { entity: "Person", id: ADA_RECORD } } });
    assert.equal(share.status, 201);
    const [got] = (await call("GET", "/api/messages?box=in", { cookie: pat })).body;
    assert.equal(got.link, link);
    assert.deepEqual(got.about, { entity: "Person", id: ADA_RECORD });
    assert.equal((await call("GET", `/api/Person/${ADA_RECORD}`, { cookie: pat })).status, 403, "within-role: sharing never grants access");
    assert.equal((await call("POST", "/api/messages", { cookie: pat, body: { to: [idOf("Admin")], text: "See this", about: { entity: "Person", id: ADA_RECORD } } })).status, 403, "nor may Pat send what Pat can't see");
  });
}

test("share: a Feature turned off in the design catalog answers 404; private notes only when sharing is off", async (t) => {
  const { call, admin } = await start(t, { catalog: { type: "design-catalog", features: { messaging: { enabled: false }, sharing: { enabled: false }, annotations: { parameters: { sharing: false } } } } });
  assert.deepEqual((await call("GET", "/api/share", { cookie: admin })).body, { logins: true, annotations: true, sharedNotes: false, messaging: false, sharing: false, agent: true });
  assert.equal((await call("GET", "/api/messages", { cookie: admin })).status, 404);
  assert.equal((await call("GET", "/api/people", { cookie: admin })).status, 404);
  assert.equal((await call("POST", "/api/annotations", { cookie: admin, body: { page: "people", text: "Mine", shared: true } })).status, 403, "every note is its author's");
  assert.equal((await call("POST", "/api/annotations", { cookie: admin, body: { page: "people", text: "Mine" } })).status, 201);
});
