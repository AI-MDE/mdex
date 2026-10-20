import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Auth, AuthSettings, AuthMode, MemoryUserStore, PasswordHasher } from "../src/index.ts";
import { NodeAuthRoutes } from "../src/node/index.ts";

async function serve() {
  const auth = new Auth({ settings: new AuthSettings({ mode: AuthMode.Local, secret: "n".repeat(32) }), users: new MemoryUserStore(), hasher: new PasswordHasher({ cost: 1 << 10 }) });
  await auth.seed.load([{ email: "maya@example.com", name: "Maya", roles: ["employee"], password: "maya-password" }]);
  const routes = new NodeAuthRoutes(auth);
  const server = http.createServer(async (req, res) => {
    if (await routes.handle(req, res)) return;
    const principal = await routes.authenticate(req);
    res.statusCode = principal ? 200 : 401;
    res.end(JSON.stringify(principal));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test("over HTTP: log in, carry the cookie, log out", async (t) => {
  const { server, base } = await serve();
  t.after(() => server.close());
  assert.equal((await fetch(`${base}/api/anything`)).status, 401);
  const json = { "content-type": "application/json" };
  const refused = await fetch(`${base}/auth/login`, { method: "POST", headers: json, body: JSON.stringify({ email: "maya@example.com", password: "wrong-password" }) });
  assert.equal(refused.status, 401);
  assert.equal((await refused.json()).code, "unauthenticated");
  const login = await fetch(`${base}/auth/login`, { method: "POST", headers: json, body: JSON.stringify({ email: "maya@example.com", password: "maya-password" }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.match(login.headers.get("set-cookie"), /HttpOnly/);
  assert.equal((await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json()).name, "Maya");
  assert.equal((await fetch(`${base}/api/anything`, { headers: { cookie } })).status, 200);
  const logout = await fetch(`${base}/auth/logout`, { method: "POST", headers: { cookie } });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await fetch(`${base}/auth/login`, { method: "POST", headers: json, body: "not json" })).status, 400);
  // A body not declared JSON (what another site's form can send without asking) is not read.
  assert.equal((await fetch(`${base}/auth/login`, { method: "POST", body: JSON.stringify({ email: "maya@example.com", password: "maya-password" }) })).status, 415);
});
