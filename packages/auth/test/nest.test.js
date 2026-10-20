// The NestJS adapter, in a real Nest application (Express platform): the /auth routes, the guard
// refusing a request with no login, the principal in a handler. Nest's decorators are applied as
// plain calls, since this code runs with no decorator syntax.
import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Auth, AuthSettings, AuthMode, MemoryUserStore, PasswordHasher } from "../src/index.ts";
import { AuthModule, CurrentPrincipal } from "../src/nest/index.ts";

class PeopleController {
  whoAmI(principal) { return { name: principal.name, roles: principal.roles }; }
  health() { return { status: "healthy" }; }
}
Controller()(PeopleController);
Get("whoami")(PeopleController.prototype, "whoAmI", Object.getOwnPropertyDescriptor(PeopleController.prototype, "whoAmI"));
CurrentPrincipal()(PeopleController.prototype, "whoAmI", 0);
Get("health")(PeopleController.prototype, "health", Object.getOwnPropertyDescriptor(PeopleController.prototype, "health"));

async function serve(t) {
  const auth = new Auth({ settings: new AuthSettings({ mode: AuthMode.Local, secret: "z".repeat(32) }), users: new MemoryUserStore(), hasher: new PasswordHasher({ cost: 1 << 10 }) });
  await auth.seed.load([{ email: "maya@example.com", name: "Maya", roles: ["employee"], password: "maya-password" }]);
  class AppModule {}
  Module({ imports: [AuthModule.forRoot({ auth, publicPaths: ["/health"] })], controllers: [PeopleController] })(AppModule);
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  return `http://127.0.0.1:${app.getHttpServer().address().port}`;
}

test("nest: a route needs a login; /auth logs in; the handler gets the principal", async (t) => {
  const base = await serve(t);
  assert.equal((await fetch(`${base}/health`)).status, 200, "a public path");
  const refused = await fetch(`${base}/whoami`);
  assert.equal(refused.status, 401);
  const wrong = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "maya@example.com", password: "wrong-password" }) });
  assert.equal(wrong.status, 401);
  const login = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "maya@example.com", password: "maya-password", token: true }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.deepEqual(await (await fetch(`${base}/whoami`, { headers: { cookie } })).json(), { name: "Maya", roles: ["employee"] });
  assert.equal((await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json()).email, "maya@example.com");
  const { token } = await login.json();
  assert.equal((await fetch(`${base}/whoami`, { headers: { authorization: `Bearer ${token}` } })).status, 200);
});
