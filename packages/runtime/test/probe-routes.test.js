// What the acceptance probe needs, served by the runtime for every application (src/http/ProbeRoutes.ts):
// every operation's route, and a development session per role.
import test from "node:test";
import assert from "node:assert/strict";
import { ProbeRoutes } from "../src/http/ProbeRoutes.ts";
import { RuntimeAuth } from "../src/auth/RuntimeAuth.ts";

const entities = new Map([["LeaveRequest", { operations: {
  list: { action: "list" }, get: { action: "get" }, create: { action: "create" }, update: { action: "update" },
  delete: { action: "delete" }, approve: { action: "transition", transition: "approve" }, recalculate: { action: "method", method: "recalculate" },
} }]]);

test("every operation has its route, relative to /api; a read is its record's, not the list's", () => {
  const routes = new ProbeRoutes({ entities, auth: RuntimeAuth.none() }).operations();
  assert.deepEqual(routes.map((r) => `${r.operation} ${r.method} ${r.path}`), [
    "read GET /LeaveRequest/{id}", "create POST /LeaveRequest", "update PATCH /LeaveRequest/{id}",
    "delete DELETE /LeaveRequest/{id}", "approve POST /LeaveRequest/approve", "recalculate POST /LeaveRequest/recalculate",
  ]);
});

function exchange(routes, method, path, body) {
  const req = Object.assign(require_stream(body), { method });
  const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  return routes.handle(req, res, path).then((handled) => ({ handled, status: res.statusCode, json: res.body ? JSON.parse(res.body) : null }));
}
// A request body as the routes read it: a readable stream of its text.
function require_stream(body) {
  const listeners = {};
  const req = { setEncoding() {}, on(event, fn) { listeners[event] = fn; if (event === "end") queueMicrotask(() => { if (body) listeners.data?.(body); fn(); }); return req; } };
  return req;
}

test("the operations are answered at /api/__mde/operations; another path is not the probe's", async () => {
  const routes = new ProbeRoutes({ entities, auth: RuntimeAuth.none() });
  const r = await exchange(routes, "GET", "/api/__mde/operations");
  assert.equal(r.status, 200);
  assert.equal(r.json.length, 6);
  assert.equal((await exchange(routes, "GET", "/api/LeaveRequest")).handled, false);
});

test("with no logins there is no session to give: the caller names its role", async () => {
  const r = await exchange(new ProbeRoutes({ entities, auth: RuntimeAuth.none() }), "POST", "/api/__mde/session", JSON.stringify({ role: "manager" }));
  assert.equal(r.status, 409);
  assert.match(r.json.message, /x-role/);
});
