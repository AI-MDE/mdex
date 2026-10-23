// The insurance test bed end to end, over HTTP, as its users: a clerk submits a claim; its process
// starts (a subscription), verifies coverage through the API (Claim.verifyCoverage, as the engine's
// own user), and gives the assessment to the assessors as a work item; an assessor completes it from
// their work; the application restarts while the process waits for the payment; the clerk confirms
// the payment and the process ends, completing its work item. An uncovered claim is rejected at once.
//
// The runtime installs the engine itself (MDE_PROCESSES=bpmn) and deploys app/processes. The engine's
// state is beside the application's data, a temporary folder, or in PostgreSQL when BPMN_TEST_PG_URL is
// set (its own table, dropped afterwards).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Component } from "@ai-mde/runtime";
import { PostgresDocumentStore } from "@ai-mde/process-bpmn";
import { InsuranceApplication } from "../app/backend/app.ts";

const PROJECT = fileURLToPath(new URL("..", import.meta.url));
const C1 = "6f1c2a40-0000-4000-8000-000000000001", C2 = "6f1c2a40-0000-4000-8000-000000000002";
const PG = process.env.BPMN_TEST_PG_URL;
const TABLE = "bpmn_insurance_" + randomUUID().slice(0, 8);

const work = fs.mkdtempSync(path.join(os.tmpdir(), "insurance-"));
const env = {
  ...process.env, NODE_ENV: "test", MDE_LOG_LEVEL: "error", MDE_SERVE_PAGES: "false", AUTH_MODE: "local",
  AUTH_SECRET: "s".repeat(48), AUTH_ADMIN_ROLE: "admin", MDE_PROCESSES: "bpmn", PROCESS_SYNC_SECONDS: "0",
  ...(PG ? { PROCESS_DATABASE_URL: PG, PROCESS_TABLE: TABLE } : {}),
  MDE_RUNTIME_PATHS: JSON.stringify({ dataFile: path.join(work, "data.json"), logFile: path.join(work, "logs", "runtime.log") }),
};
/** The application as it runs, on a free port. */
async function start() {
  const app = new InsuranceApplication({ project: PROJECT, port: 0, env });
  await app.start();
  const base = `http://127.0.0.1:${app.port}`;
  const tokens = new Map();
  const as = async (email) => {
    if (!tokens.has(email)) {
      const res = await fetch(base + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: `${({ ana: "assessor", bo: "reviewer" })[email.split("@")[0]] ?? email.split("@")[0]}-password`, token: true }) });
      assert.equal(res.status, 200, `${email} signs in`);
      tokens.set(email, (await res.json()).token);
    }
    return tokens.get(email);
  };
  const call = async (email, method, url, body, headers = {}) => {
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${await as(email)}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, replayed: res.headers.get("idempotent-replayed") === "true" };
  };
  return { app, call };
}
async function until(check, what, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
const workItems = async (call) => (await call("admin@insurance.test", "GET", "/api/WorkItem")).body;

test("a property claim is handled by its process, through the application's API and its work items, across a restart", async (t) => {
  t.after(async () => {
    if (PG) { const s = new PostgresDocumentStore({ connectionString: PG, table: TABLE }); await s.drop(); await s.close(); }
    fs.rmSync(work, { recursive: true, force: true });
  });
  let { app, call } = await start();

  // The clerk submits the claim: the subscription starts its process.
  assert.equal((await call("clerk@insurance.test", "POST", "/api/Claim/submit", { id: C1 })).status, 200);
  const handling = await until(async () => (await workItems(call)).find((w) => w.type === "ClaimHandling" && w.status === "open"), "the claim's process work item");
  assert.equal(handling.process, "property-claim@2");
  assert.equal(handling.origin, "process");
  const links = await until(async () => { const l = (await call("admin@insurance.test", "GET", "/api/Link")).body.filter((x) => x.workItem === handling.id); return l.length ? l : null; }, "the process work item's link");
  assert.deepEqual(links.map((l) => [l.name, l.target.entity, l.target.id]), [["claim", "Claim", C1]]);

  // The assessment is a child work item, for the assessors (a Candidate assignment to the role), in Ana's work.
  const task = await until(async () => (await workItems(call)).find((w) => w.parent === handling.id && w.element === "AssessClaim"), "the assessment task");

  // Before it, coverage was verified by the application's own operation, called as the engine's user.
  assert.equal((await call("clerk@insurance.test", "GET", `/api/Claim/${C1}`)).body.covered, true);
  assert.equal((await call("ana@insurance.test", "POST", "/api/Claim/verifyCoverage", { id: C1 })).status, 403, "only the engine's role may");
  assert.deepEqual([task.type, task.title, task.status], ["Task", "Assess claim", "open"]);
  const assignments = (await call("admin@insurance.test", "GET", "/api/Assignment")).body.filter((a) => a.workItem === task.id);
  assert.deepEqual(assignments.map((a) => [a.type, a.assignee.kind, a.assignee.id]), [["Candidate", "role", "assessor"]]);
  const mine = await call("ana@insurance.test", "GET", "/work");
  assert.equal(mine.status, 200);
  assert.ok(JSON.stringify(mine.body).includes(task.id), "the task is in Ana's work");

  // Only whom it is assigned to completes it: not Bo, though Bo may complete work items.
  const refused = await call("bo@insurance.test", "POST", "/api/WorkItem/complete", { id: task.id });
  assert.equal(refused.status, 403);
  assert.match(refused.body.message, /completed by whom it is assigned to/);

  // Ana completes it, with her assessment: the process advances (after commit) to wait for the payment.
  assert.equal((await call("ana@insurance.test", "PATCH", `/api/WorkItem/${task.id}`, { output: { assessment: "pay" } })).status, 200);
  assert.equal((await call("ana@insurance.test", "POST", "/api/WorkItem/complete", { id: task.id })).status, 200);
  const engine = await app.get(Component.ProcessEngine);
  const instance = await until(async () => {
    const [item] = await engine.server.dataStore.findItems({ "items.elementId": "PaymentConfirmed", "items.status": "wait" });
    return item?.instanceId;
  }, "the process to wait for the payment");
  assert.equal(instance, handling.id, "the instance is its work item: one id");
  const [saved] = await engine.server.dataStore.findInstances({ id: instance }, "full");
  assert.equal(saved.data.assessment, "pay");
  assert.equal(saved.items.filter((i) => i.elementId === "AssessClaim").length, 1, "advanced once");

  // The processes' routes: the deployed definitions, and the instance, for whoever may read its work item.
  const definitions = await call("ana@insurance.test", "GET", "/processes/definitions");
  assert.deepEqual(definitions.body.map((d) => [d.processKey, d.latest]), [["property-claim", "2"]]);

  // The process told the application the claim is assessed: a business event, reported once, about the claim.
  const assessed = await until(async () => {
    const found = (await call("admin@insurance.test", "GET", "/events?type=claim-assessed")).body;
    return found.length ? found : null;
  }, "the claim-assessed event");
  assert.equal(assessed.length, 1);
  assert.deepEqual([assessed[0].subject.entity, assessed[0].subject.id, assessed[0].data.number, assessed[0].actor.id], ["Claim", C1, "C-1001", "process-engine"]);
  const viewed = await call("ana@insurance.test", "GET", `/processes/instances/${instance}`);
  assert.deepEqual([viewed.status, viewed.body.workItemId, viewed.body.status], [200, handling.id, "running"]);
  assert.equal((await call("ana@insurance.test", "POST", "/processes/messages", { messageKey: "PaymentConfirmed", correlation: { claim: C1 } })).status, 403, "messages are the administrator's");

  // The application restarts while the process waits.
  await app.stop();
  ({ app, call } = await start());

  // The clerk confirms the payment: the message ends the process, and its work item is completed.
  assert.equal((await call("clerk@insurance.test", "POST", "/api/Claim/confirmPayment", { id: C1 })).status, 200);
  await until(async () => (await workItems(call)).find((w) => w.id === handling.id)?.status === "completed", "the process work item to be completed");
  assert.equal((await (await app.get(Component.ProcessEngine)).get(instance, { principalId: "test" })).status, "completed");
  assert.equal((await workItems(call)).find((w) => w.id === task.id).status, "completed");

  // An uncovered claim, started through the processes' route, twice with one Idempotency-Key: one
  // instance, rejected by the process at once, no task given to anyone.
  const start2 = { processKey: "property-claim", businessRefs: { claim: { entity: "Claim", id: C2 } } };
  const first = await call("clerk@insurance.test", "POST", "/processes/instances", start2, { "Idempotency-Key": "claim-2" });
  const again = await call("clerk@insurance.test", "POST", "/processes/instances", start2, { "Idempotency-Key": "claim-2" });
  assert.equal(first.status, 201);
  assert.deepEqual([again.status, again.body.instanceId, again.replayed], [201, first.body.instanceId, true]);
  assert.equal(first.body.status, "completed");
  const rejected = (await workItems(call)).find((w) => w.id === first.body.workItemId);
  await until(async () => (await workItems(call)).find((w) => w.id === first.body.workItemId)?.status === "completed", "the uncovered claim's work item to be completed");
  assert.equal((await workItems(call)).filter((w) => w.parent === rejected.id).length, 0);
  assert.equal((await workItems(call)).filter((w) => w.type === "ClaimHandling").length, 2, "one work item per process, the repeat made none");
  assert.equal((await call("clerk@insurance.test", "GET", `/api/Claim/${C2}`)).body.covered, false);
  await app.stop();
});
