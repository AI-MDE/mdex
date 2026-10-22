// The insurance test bed end to end, over HTTP, as its users: a clerk submits a claim; its process
// starts (a subscription), verifies coverage through the API (Claim.verifyCoverage, as the engine's
// own user), and gives the assessment to the assessors as a work item; an assessor completes it from
// their work; the application restarts while the process waits for the payment; the clerk confirms
// the payment and the process ends, completing its work item. An uncovered claim is rejected at once.
//
// The engine's state is in memory, kept across the restart, or in PostgreSQL when BPMN_TEST_PG_URL is
// set (its own table, dropped afterwards). The application's data is a temporary file.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Component } from "@ai-mde/runtime";
import { MemoryDocumentStore } from "@ai-mde/bpmn-server";
import { PostgresDocumentStore } from "@ai-mde/process-bpmn";
import { InsuranceApplication } from "../app/backend/app.ts";

const PROJECT = fileURLToPath(new URL("..", import.meta.url));
const C1 = "6f1c2a40-0000-4000-8000-000000000001", C2 = "6f1c2a40-0000-4000-8000-000000000002";
const PG = process.env.BPMN_TEST_PG_URL;
const TABLE = "bpmn_insurance_" + randomUUID().slice(0, 8);

const work = fs.mkdtempSync(path.join(os.tmpdir(), "insurance-"));
const env = {
  ...process.env, NODE_ENV: "test", MDE_LOG_LEVEL: "error", MDE_SERVE_PAGES: "false", AUTH_MODE: "local",
  AUTH_SECRET: "s".repeat(48), AUTH_ADMIN_ROLE: "admin",
  PROCESS_ENGINE_EMAIL: "engine@insurance.test", PROCESS_ENGINE_PASSWORD: "engine-password",
  MDE_RUNTIME_PATHS: JSON.stringify({ dataFile: path.join(work, "data.json"), logFile: path.join(work, "logs", "runtime.log") }),
};
const memory = new MemoryDocumentStore();

/** The application as it runs, on a free port, its engine's state in the store the test keeps. */
class TestBed extends InsuranceApplication {
  processStore() { return PG ? new PostgresDocumentStore({ connectionString: PG, table: TABLE }) : memory; }
}
async function start() {
  const app = new TestBed({ project: PROJECT, port: 0, env });
  await app.start();
  const base = `http://127.0.0.1:${app.port}`;
  const tokens = new Map();
  const as = async (email) => {
    if (!tokens.has(email)) {
      const res = await fetch(base + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: `${email.split("@")[0] === "ana" ? "assessor" : email.split("@")[0]}-password`, token: true }) });
      assert.equal(res.status, 200, `${email} signs in`);
      tokens.set(email, (await res.json()).token);
    }
    return tokens.get(email);
  };
  const call = async (email, method, url, body) => {
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${await as(email)}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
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
  assert.equal(handling.process, "property-claim@1");
  assert.equal(handling.origin, "process");
  const links = (await call("admin@insurance.test", "GET", "/api/Link")).body.filter((l) => l.workItem === handling.id);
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

  // Ana completes it, with her assessment: the process advances (after commit) to wait for the payment.
  assert.equal((await call("ana@insurance.test", "PATCH", `/api/WorkItem/${task.id}`, { output: { assessment: "pay" } })).status, 200);
  assert.equal((await call("ana@insurance.test", "POST", "/api/WorkItem/complete", { id: task.id })).status, 200);
  const engine = await app.get(Component.ProcessEngine);
  const instance = await until(async () => {
    const [item] = await engine.server.dataStore.findItems({ "items.elementId": "PaymentConfirmed", "items.status": "wait" });
    return item?.instanceId;
  }, "the process to wait for the payment");
  const [saved] = await engine.server.dataStore.findInstances({ id: instance }, "full");
  assert.equal(saved.data.assessment, "pay");
  assert.equal(saved.items.filter((i) => i.elementId === "AssessClaim").length, 1, "advanced once");

  // The application restarts while the process waits.
  await app.stop();
  ({ app, call } = await start());

  // The clerk confirms the payment: the message ends the process, and its work item is completed.
  assert.equal((await call("clerk@insurance.test", "POST", "/api/Claim/confirmPayment", { id: C1 })).status, 200);
  await until(async () => (await workItems(call)).find((w) => w.id === handling.id)?.status === "completed", "the process work item to be completed");
  assert.equal((await (await app.get(Component.ProcessEngine)).get(instance, { principalId: "test" })).status, "completed");
  assert.equal((await workItems(call)).find((w) => w.id === task.id).status, "completed");

  // An uncovered claim: rejected by the process at once, no task given to anyone.
  assert.equal((await call("clerk@insurance.test", "POST", "/api/Claim/submit", { id: C2 })).status, 200);
  const rejected = await until(async () => (await workItems(call)).find((w) => w.type === "ClaimHandling" && w.id !== handling.id && w.status === "completed"), "the uncovered claim's process to end");
  assert.equal((await workItems(call)).filter((w) => w.parent === rejected.id).length, 0);
  assert.equal((await call("clerk@insurance.test", "GET", `/api/Claim/${C2}`)).body.covered, false);
  await app.stop();
});
