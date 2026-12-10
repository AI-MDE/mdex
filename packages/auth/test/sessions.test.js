import test from "node:test";
import assert from "node:assert/strict";
import { User, PasswordHasher, SessionCodec, SessionCookie, AuthSettings, AuthMode } from "../src/index.ts";

const SECRET = "x".repeat(32);

test("a password hash verifies its password and no other", async () => {
  const hasher = new PasswordHasher({ cost: 1 << 10 });
  const hash = await hasher.hash("correct horse");
  assert.match(hash, /^scrypt\$1024\$8\$1\$/);
  assert.equal(hash.includes("correct horse"), false);
  assert.equal(await hasher.verify("correct horse", hash), true);
  assert.equal(await hasher.verify("wrong horse", hash), false);
  assert.equal(await hasher.verify("correct horse", undefined), false);
  assert.notEqual(await hasher.hash("correct horse"), hash, "salted");
});

test("a short password is refused", async () => {
  await assert.rejects(new PasswordHasher({ cost: 1 << 10 }).hash("short"), (e) => e.status === 400);
});

test("a session token reads back, and a tampered or expired one does not", () => {
  const codec = new SessionCodec({ secret: SECRET, lifetimeSeconds: 60 });
  const user = User.create({ email: "a@b.c" });
  const { token, expiresAt } = codec.issue(user);
  assert.ok(expiresAt.getTime() > Date.now());
  assert.equal(codec.read(token).sub, user.id);
  const [body, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url")), sub: "someone-else" })).toString("base64url");
  assert.equal(codec.read(`${forged}.${signature}`), null);
  assert.equal(new SessionCodec({ secret: "y".repeat(32), lifetimeSeconds: 60 }).read(token), null, "another secret");
  assert.equal(new SessionCodec({ secret: SECRET, lifetimeSeconds: -1 }).read(new SessionCodec({ secret: SECRET, lifetimeSeconds: -1 }).issue(user).token), null, "expired");
  assert.equal(codec.read("garbage"), null);
});

test("the session cookie is HttpOnly and SameSite, Secure when asked, and reads back", () => {
  const cookie = new SessionCookie({ secure: true });
  const value = cookie.set({ token: "abc.def", expiresAt: new Date(Date.now() + 3600_000) });
  assert.match(value, /^mde_session=abc\.def; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  assert.equal(cookie.read("other=1; mde_session=abc.def"), "abc.def");
  assert.equal(cookie.read(undefined), undefined);
  assert.match(cookie.clear(), /Max-Age=0/);
});

test("settings: the mode defaults from the mapping, local needs a secret, the bypass is refused in production", () => {
  assert.equal(AuthSettings.fromEnvironment({}).mode, AuthMode.None);
  assert.throws(() => AuthSettings.fromEnvironment({}, { usersMapped: true }), /AUTH_SECRET/);
  const local = AuthSettings.fromEnvironment({ AUTH_SECRET: SECRET, AUTH_BYPASS: "1", NODE_ENV: "development" }, { usersMapped: true });
  assert.equal(local.local, true);
  assert.equal(local.bypass, true);
  assert.equal(local.sessionSeconds, 12 * 3600);
  assert.throws(() => AuthSettings.fromEnvironment({ AUTH_MODE: "local", AUTH_SECRET: SECRET, AUTH_BYPASS: "1", NODE_ENV: "production" }), /production/);
  assert.throws(() => AuthSettings.fromEnvironment({ AUTH_SECRET: SECRET, AUTH_BYPASS: "1" }, { usersMapped: true }), /NODE_ENV=development/, "no NODE_ENV is not development");
  assert.throws(() => AuthSettings.fromEnvironment({ AUTH_SECRET: SECRET, AUTH_DEV_PASSWORD: "dev-password" }, { usersMapped: true }), /NODE_ENV=development/);
  assert.throws(() => AuthSettings.fromEnvironment({ AUTH_MODE: "oauth" }), /AUTH_MODE/);
  assert.equal(AuthSettings.fromEnvironment({ AUTH_MODE: "none" }, { usersMapped: true }).mode, AuthMode.None, "AUTH_MODE wins");
});

test("AUTH_SUPER_USER_ROLE: the role that passes every authorization check; with no logins, development only", () => {
  assert.equal(AuthSettings.fromEnvironment({}).superUserRole, undefined, "none unless set");
  assert.equal(AuthSettings.fromEnvironment({ AUTH_MODE: "local", AUTH_SECRET: SECRET, AUTH_SUPER_USER_ROLE: " superUser ", NODE_ENV: "production" }).superUserRole, "superUser", "with logins, in production too");
  assert.equal(AuthSettings.fromEnvironment({ AUTH_SUPER_USER_ROLE: "superUser", NODE_ENV: "development" }).superUserRole, "superUser");
  assert.throws(() => AuthSettings.fromEnvironment({ AUTH_SUPER_USER_ROLE: "superUser", NODE_ENV: "production" }), /AUTH_MODE=none needs NODE_ENV=development/, "with no logins anyone could name it");
  assert.throws(() => AuthSettings.fromEnvironment({ AUTH_SUPER_USER_ROLE: "superUser" }), /AUTH_MODE=none needs NODE_ENV=development/, "no NODE_ENV is not development");
});
