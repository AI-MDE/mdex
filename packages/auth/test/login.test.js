import test from "node:test";
import assert from "node:assert/strict";
import { Auth, AuthSettings, AuthMode, MemoryUserStore, PasswordHasher, UserStatus, AuthError } from "../src/index.ts";

const SECRET = "s".repeat(32);
const hasher = new PasswordHasher({ cost: 1 << 10 });

async function setup(settings = {}) {
  const users = new MemoryUserStore();
  const auth = new Auth({ settings: new AuthSettings({ mode: AuthMode.Local, secret: SECRET, adminRole: "hrAdministrator", ...settings }), users, hasher, knownRoles: () => ["employee", "hrAdministrator", "manager"] });
  await auth.seed.load([
    { email: "admin@example.com", name: "Admin", roles: ["hrAdministrator"], password: "admin-password" },
    { email: "maya@example.com", name: "Maya", roles: ["employee"], password: "maya-password" },
    { email: "noah@example.com", name: "Noah", roles: ["employee"] },
  ]);
  const idOf = async (email) => (await users.findByEmail(email)).id;
  return { auth, users, idOf };
}
const cookieOf = (setCookie) => setCookie.split(";")[0];

test("a login with the right password gives a session the Authenticator accepts, by cookie or bearer", async () => {
  const { auth } = await setup();
  const result = await auth.endpoints.handle("POST", "/auth/login", null, { email: "MAYA@example.com", password: "maya-password", token: true });
  assert.equal(result.status, 200);
  assert.equal(result.body.principal.name, "Maya");
  assert.deepEqual((await auth.authenticate({ headers: { cookie: cookieOf(result.setCookie) } })).roles, ["employee"]);
  assert.equal((await auth.authenticate({ headers: { authorization: `Bearer ${result.body.token}` } })).name, "Maya");
  assert.equal(await auth.authenticate({ headers: {} }), null);
});

test("a wrong password, or an unknown email, is refused alike", async () => {
  const { auth } = await setup();
  const wrong = await auth.endpoints.handle("POST", "/auth/login", null, { email: "maya@example.com", password: "nope-nope" }).catch((e) => e);
  const unknown = await auth.endpoints.handle("POST", "/auth/login", null, { email: "who@example.com", password: "nope-nope" }).catch((e) => e);
  assert.ok(wrong instanceof AuthError && wrong.status === 401);
  assert.equal(unknown.message, wrong.message);
});

test("a user with no password logs in only with the development password", async () => {
  const { auth: plain } = await setup();
  await assert.rejects(plain.login.login("noah@example.com", "dev-password"), (e) => e.status === 401);
  const { auth } = await setup({ devPassword: "dev-password" });
  assert.equal((await auth.login.login("noah@example.com", "dev-password")).user.name, "Noah");
  await assert.rejects(auth.login.login("maya@example.com", "dev-password"), (e) => e.status === 401, "one with its own password needs it");
});

test("the bypass issues the same session, and only when it is on", async () => {
  const { auth: off, idOf: idOff } = await setup();
  await assert.rejects(off.endpoints.handle("POST", "/auth/login-as", null, { userId: await idOff("noah@example.com") }), (e) => e.status === 403);
  const { auth, idOf } = await setup({ bypass: true });
  const picked = await auth.endpoints.handle("POST", "/auth/login-as", null, { userId: await idOf("noah@example.com") });
  assert.equal((await auth.authenticate({ headers: { cookie: cookieOf(picked.setCookie) } })).name, "Noah");
  const list = await auth.endpoints.handle("GET", "/auth/users", null);
  assert.deepEqual(list.body.map((u) => u.name).sort(), ["Admin", "Maya", "Noah"]);
  assert.equal(JSON.stringify(list.body).includes("scrypt"), false);
});

test("a changed password ends the sessions issued before it", async () => {
  const { auth } = await setup();
  const first = await auth.login.login("maya@example.com", "maya-password");
  const principal = await auth.authenticate({ headers: { authorization: `Bearer ${first.session.token}` } });
  const changed = await auth.endpoints.handle("POST", "/auth/password", principal, { current: "maya-password", password: "new-password", token: true });
  assert.equal(await auth.authenticate({ headers: { authorization: `Bearer ${first.session.token}` } }), null);
  assert.equal((await auth.authenticate({ headers: { authorization: `Bearer ${changed.body.token}` } })).name, "Maya");
  await assert.rejects(auth.login.login("maya@example.com", "maya-password"), (e) => e.status === 401);
});

test("a disabled user's session stops working at once", async () => {
  const { auth, users } = await setup();
  const { session } = await auth.login.login("maya@example.com", "maya-password");
  const maya = await users.findByEmail("maya@example.com");
  maya.setStatus(UserStatus.Disabled);
  await users.save(maya);
  assert.equal(await auth.authenticate({ headers: { authorization: `Bearer ${session.token}` } }), null);
  await assert.rejects(auth.login.login("maya@example.com", "maya-password"), (e) => e.status === 401);
});

test("only the administrator manages users; roles must be known", async () => {
  const { auth, idOf } = await setup();
  const admin = await auth.authenticate({ headers: { authorization: `Bearer ${(await auth.login.login("admin@example.com", "admin-password")).session.token}` } });
  const maya = await auth.authenticate({ headers: { authorization: `Bearer ${(await auth.login.login("maya@example.com", "maya-password")).session.token}` } });
  const noah = await idOf("noah@example.com");
  await assert.rejects(auth.endpoints.handle("PATCH", `/auth/users/${noah}`, maya, { roles: ["manager"] }), (e) => e.status === 403);
  await assert.rejects(auth.endpoints.handle("GET", "/auth/users", null), (e) => e.status === 401);
  await assert.rejects(auth.endpoints.handle("PATCH", `/auth/users/${noah}`, admin, { roles: ["pilot"] }), (e) => e.status === 400);
  const changed = await auth.endpoints.handle("PATCH", `/auth/users/${noah}`, admin, { roles: ["employee", "manager"] });
  assert.deepEqual(changed.body.roles, ["employee", "manager"]);
  await auth.endpoints.handle("POST", `/auth/users/${noah}/password`, admin, { password: "noah-password" });
  assert.equal((await auth.login.login("noah@example.com", "noah-password")).user.name, "Noah");
  await assert.rejects(auth.endpoints.handle("PATCH", `/auth/users/${admin.id}`, admin, { status: "disabled" }), (e) => e.status === 400);
});

test("the seed does not change users already there", async () => {
  const { auth, users } = await setup();
  assert.equal(await auth.seed.load([{ email: "maya@example.com", roles: ["hrAdministrator"], password: "other-password" }]), 0);
  assert.deepEqual((await users.findByEmail("maya@example.com")).ownRoles, ["employee"]);
});

test("AUTH_MODE=none: the caller names its role, and there are no logins", async () => {
  const auth = new Auth({ settings: new AuthSettings({ mode: AuthMode.None }), users: new MemoryUserStore() });
  const principal = await auth.authenticate({ headers: { "x-role": "manager", "x-actor": "Pat" } });
  assert.deepEqual([principal.id, principal.roles], ["Pat", ["manager"]]);
  assert.equal((await auth.endpoints.handle("POST", "/auth/login", null, {})).status, 404);
  assert.equal((await auth.endpoints.handle("GET", "/auth/settings", null)).body.mode, "none");
});

test("/auth/me answers the principal, or 401", async () => {
  const { auth } = await setup();
  await assert.rejects(auth.endpoints.handle("GET", "/auth/me", null), (e) => e.status === 401);
  const { session } = await auth.login.login("maya@example.com", "maya-password");
  const principal = await auth.authenticate({ headers: { authorization: `Bearer ${session.token}` } });
  assert.equal((await auth.endpoints.handle("GET", "/auth/me", principal)).body.email, "maya@example.com");
});

test("wrong passwords in a row lock that email's logins for a while; the right one clears the count", async () => {
  const { auth } = await setup();
  for (let i = 0; i < 4; i++) await assert.rejects(auth.login.login("maya@example.com", "wrong-password"), (e) => e.status === 401);
  await auth.login.login("maya@example.com", "maya-password");   // the count starts again
  for (let i = 0; i < 5; i++) await assert.rejects(auth.login.login("maya@example.com", "wrong-password"), (e) => e.status === 401);
  await assert.rejects(auth.login.login("maya@example.com", "maya-password"), (e) => e.status === 429, "locked, even with the right password");
  await auth.login.login("admin@example.com", "admin-password");   // another email is not locked
});

test("the session token is in the answer only when the client asks for it", async () => {
  const { auth } = await setup();
  const page = await auth.endpoints.handle("POST", "/auth/login", null, { email: "maya@example.com", password: "maya-password" });
  assert.equal(page.body.token, undefined);
  assert.match(page.setCookie, /HttpOnly/);
});
