// The skeleton's tests: what every application on the runtime relies on, in miniature, through the API against the
// running application (mdex-app test sets MDE_APP_URL). mde prepare runs them before preparing a project: they pass
// when the framework and its install work. With logins (AUTH_MODE=local, as mde prepare writes .env for the
// skeleton), sessions come from /api/__mde/session (AUTH_BYPASS) and passwords from AUTH_DEV_PASSWORD.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const env = Object.fromEntries(fs.existsSync(".env") ? fs.readFileSync(".env", "utf8").split("\n")
  .map((l) => l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m![1], m![2]]) : []);
const url = process.env.MDE_APP_URL ?? `http://127.0.0.1:${env.MDE_RUNTIME_PORT ?? 3092}`;
const local = env.AUTH_MODE === "local";
type Json = Record<string, any>;

async function call(path: string, { method = "GET", body, token, role }: { method?: string; body?: unknown; token?: string; role?: string } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (role && !local) headers["x-role"] = role;
  const res = await fetch(`${url}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Json };
}
/** Who is calling as a role: a session's token with logins, the x-role header without. */
async function as(role: string) {
  if (!local) return { role };
  const r = await call("/api/__mde/session", { method: "POST", body: { role } });
  assert.equal(r.status, 200, `a session for ${role}: ${JSON.stringify(r.body)}`);
  return { token: r.body.token as string };
}

test("the application is healthy, its design loaded", async () => {
  const health = (await call("/health")).body;
  assert.equal(health.status, "healthy");
  assert.equal(health.entities, 3);
});

test("a writer creates a notebook and publishes it (a transition)", async () => {
  const writer = await as("writer");
  const owner = (await call("/api/Member", writer)).body[0].id;
  const made = await call("/api/Notebook", { method: "POST", body: { title: "Plans", owner }, ...writer });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.status, "Draft");
  const published = await call("/api/Notebook/publish", { method: "POST", body: { id: made.body.id }, ...writer });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  assert.equal(published.body.status, "Published");
});

test("a constraint refuses a notebook with no title, naming its rule", async () => {
  const writer = await as("writer");
  const owner = (await call("/api/Member", writer)).body[0].id;
  const r = await call("/api/Notebook", { method: "POST", body: { owner }, ...writer });
  assert.equal(r.status, 422);
  assert.equal(r.body.rule, "titled");
});

test("a code rule (an Entity Class's method) refuses a second page with the same heading", async () => {
  const writer = await as("writer");
  const notebook = (await call("/api/Notebook", writer)).body[0].id;
  const first = await call("/api/NotebookPage", { method: "POST", body: { notebook, heading: "Ideas" }, ...writer });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const again = await call("/api/NotebookPage", { method: "POST", body: { notebook, heading: "ideas" }, ...writer });
  assert.equal(again.status, 422);
  assert.equal(again.body.rule, "unique-heading");
});

test("a part goes with its whole (composition): deleting a notebook deletes its pages", async () => {
  const writer = await as("writer");
  const owner = (await call("/api/Member", writer)).body[0].id;
  const notebook = (await call("/api/Notebook", { method: "POST", body: { title: "Scratch", owner }, ...writer })).body.id;
  const page = (await call("/api/NotebookPage", { method: "POST", body: { notebook, heading: "Draft" }, ...writer })).body.id;
  assert.equal((await call(`/api/Notebook/${notebook}`, { method: "DELETE", ...writer })).status, 204);
  assert.equal((await call(`/api/NotebookPage/${page}`, writer)).status, 404);
});

test("a role without the grant is refused (403)", async () => {
  const reader = await as("reader");
  assert.equal((await call("/api/Notebook", reader)).status, 200, "the reader may read");
  const owner = (await call("/api/Member", reader)).body[0].id;
  const r = await call("/api/Notebook", { method: "POST", body: { title: "Mine", owner }, ...reader });
  assert.equal(r.status, 403);
});

test("logins: a password signs in, a wrong one is refused, no session is 401, a disabled user can't sign in", { skip: !local && "no logins (AUTH_MODE=none)" }, async () => {
  assert.equal((await call("/api/Notebook")).status, 401, "no session");
  const password = env.AUTH_DEV_PASSWORD;
  assert.ok(password, "mde prepare writes AUTH_DEV_PASSWORD for the skeleton");
  const admin = await call("/auth/login", { method: "POST", body: { email: "admin@example.com", password, token: true } });
  assert.equal(admin.status, 200, JSON.stringify(admin.body));
  const wrong = await call("/auth/login", { method: "POST", body: { email: "admin@example.com", password: `${password}-not` } });
  assert.equal(wrong.status, 401);
  const users = (await call("/auth/users", { token: admin.body.token })).body as Json[];
  const rui = users.find((u) => u.email === "rui@example.com");
  assert.ok(rui, "the seed's reader is a user");
  assert.equal((await call(`/auth/users/${rui!.id}`, { method: "PATCH", body: { status: "disabled" }, token: admin.body.token })).status, 200);
  const refused = await call("/auth/login", { method: "POST", body: { email: "rui@example.com", password } });
  assert.equal(refused.status, 401, "a disabled user is refused");
  await call(`/auth/users/${rui!.id}`, { method: "PATCH", body: { status: "active" }, token: admin.body.token });
});
