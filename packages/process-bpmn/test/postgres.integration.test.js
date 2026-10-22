// The engine's state in PostgreSQL (PostgresDocumentStore): the storage port's semantics, then two
// adapters on one database, as two servers of one application. Runs when BPMN_TEST_PG_URL is set
// (CI provides a PostgreSQL service); skipped otherwise. Its table is its own, dropped afterwards.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { DuplicateKeyError } from "@ai-mde/bpmn-server";
import { BpmnProcessEngine, PostgresDocumentStore, Outcome } from "../src/index.ts";

const PG_URL = process.env.BPMN_TEST_PG_URL;
const skip = !PG_URL && "BPMN_TEST_PG_URL is not set";
const XML = fs.readFileSync(fileURLToPath(new URL("./processes/property-claim.bpmn", import.meta.url)), "utf8");
const table = () => "bpmn_it_" + randomUUID().slice(0, 8);

test("PostgreSQL store: unique keys, MongoDB-style matching into arrays, dates, updates, upserts, removal", { skip }, async (t) => {
  const store = new PostgresDocumentStore({ connectionString: PG_URL, table: table() });
  t.after(async () => { await store.drop(); await store.close(); });
  await store.insert("d", "wf_instances", [
    { id: "i1", name: "claim", status: "wait", startedAt: new Date("2026-10-21T10:00:00Z"), items: [{ id: "a", status: "end", candidateGroups: ["assessor", "lead"] }, { id: "b", status: "wait", type: "bpmn:UserTask" }] },
    { id: "i2", name: "claim", status: "end", items: [{ id: "c", status: "end" }] },
  ]);
  await assert.rejects(store.insert("d", "wf_instances", [{ id: "i1" }]), DuplicateKeyError);
  const find = (q, p) => store.find("d", "wf_instances", q, p);
  assert.deepEqual((await find({ items: { $elemMatch: { candidateGroups: "lead" } } })).map((d) => d.id), ["i1"], "an array value matches as MongoDB matches it");
  assert.deepEqual((await find({ items: { $elemMatch: { status: "wait", type: "bpmn:UserTask" } } })).map((d) => d.id), ["i1"]);
  assert.deepEqual((await find({ name: "claim", status: { $in: ["end"] } })).map((d) => d.id), ["i2"]);
  const [one] = await find({ id: "i1" }, { startedAt: 1 });
  assert.ok(one.startedAt instanceof Date && one.startedAt.toISOString() === "2026-10-21T10:00:00.000Z");
  assert.equal(one.items, undefined);
  assert.equal(await store.update("d", "wf_instances", { id: "i2" }, { $set: { status: "archived" } }), 1);
  assert.equal((await find({ id: "i2" }))[0].status, "archived");
  assert.equal(await store.update("d", "wf_locks", { id: "l1" }, { $set: { server: "a" } }, { upsert: true }), 1);
  assert.equal((await store.find("d", "wf_locks", { id: "l1" }))[0].server, "a");
  assert.deepEqual(await store.remove("d", "wf_instances", { status: "archived" }), { deletedCount: 1 });
  assert.deepEqual((await find({})).map((d) => d.id), ["i1"]);
  assert.deepEqual(await store.find("other", "wf_instances", {}), [], "databases are apart");
});

class RecordingApi {
  constructor() { this.workItems = new Map(); }
  async createWorkItem(d) { if (this.workItems.has(d.id)) return Outcome.Already; this.workItems.set(d.id, { ...d, status: "open" }); return Outcome.Done; }
  async link() { return Outcome.Done; }
  async assign() { return Outcome.Done; }
  async transitionWorkItem(id, t) { const w = this.workItems.get(id); if (!w || w.status !== "open") return Outcome.Already; w.status = t === "complete" ? "completed" : "cancelled"; return Outcome.Done; }
  async runOperation() { return { covered: true }; }
}

test("PostgreSQL: two adapters on one database; one completion of a task wins; state survives the first adapter", { skip }, async (t) => {
  const name = table();
  const api = new RecordingApi();
  const make = (serverId) => BpmnProcessEngine.create({ api, store: new PostgresDocumentStore({ connectionString: PG_URL, table: name }), serverId, syncInterval: 0, timerPollInterval: 0, locks: { retryDelay: 20, maxTries: 50 }, log: { warn() {} } });
  const a = await make("a");
  t.after(async () => { const s = new PostgresDocumentStore({ connectionString: PG_URL, table: name }); await s.drop(); await s.close(); });
  await a.deploy({ processKey: "property-claim", version: "1", bpmnXml: XML }, { principalId: "admin" });
  const started = await a.start({ processKey: "property-claim", businessRefs: { claim: { entity: "Claim", id: "P-1" } } }, { principalId: "ada", idempotencyKey: "pg-1" });
  const task = [...api.workItems.values()].find((w) => w.parent === started.workItemId);
  const b = await make("b");
  const results = await Promise.all([a.completeTask({ taskId: task.id }, { principalId: "ana" }), b.completeTask({ taskId: task.id }, { principalId: "bo" })]);
  assert.equal(results.filter((r) => r.advanced).length, 1);
  await a.close();
  assert.deepEqual(await b.message({ messageKey: "PaymentConfirmed", correlation: { claim: "P-1" } }, { principalId: "bank" }), [started.instanceId]);
  assert.equal((await b.get(started.instanceId, { principalId: "x" })).status, "completed");
  assert.equal((await b.start({ processKey: "property-claim" }, { principalId: "ada", idempotencyKey: "pg-1" })).instanceId, started.instanceId);
  await b.close();
});
