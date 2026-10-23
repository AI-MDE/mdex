// The adapter through the runtime's ProcessEngine port, on the in-memory store, with a stand-in for
// the application's API that keeps what it is asked to do: the work items, links, assignments and
// operations a process makes, its versions, idempotency, completion, messages and cancellation.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { MemoryDocumentStore } from "@ai-mde/bpmn-server";
import { ProcessConsumer } from "@ai-mde/runtime";
import { BpmnProcessEngine, ApplicationApiError, Outcome } from "../src/index.ts";

const XML = fs.readFileSync(fileURLToPath(new URL("./processes/property-claim.bpmn", import.meta.url)), "utf8");
const NOTICE = fs.readFileSync(fileURLToPath(new URL("./processes/claim-notice.bpmn", import.meta.url)), "utf8");
const ADA = { principalId: "ada" };

/** The application, as far as the engine sees it. */
class FakeApi {
  constructor(operations = {}) { this.workItems = new Map(); this.links = []; this.assignments = []; this.calls = []; this.events = []; this.operations = operations; }
  async eventTypes() { return [{ id: "claim-assessed", subject: "Claim", facts: ["number"], version: 1, source: "external" }, { id: "claim-submitted", subject: "Claim", facts: ["number"], version: 1, source: "internal" }]; }
  async recordEvent(event, options) { this.events.push({ event, options }); return Outcome.Done; }
  async createWorkItem(draft) { if (this.workItems.has(draft.id)) return Outcome.Already; this.workItems.set(draft.id, { ...draft, status: "open" }); return Outcome.Done; }
  async link(workItemId, name, ref) { this.links.push({ workItemId, name, ref }); return Outcome.Done; }
  async assign(workItemId, type, assignee) { this.assignments.push({ workItemId, type, assignee }); return Outcome.Done; }
  async transitionWorkItem(id, transition) {
    const w = this.workItems.get(id);
    if (!w || w.status !== "open") return Outcome.Already;
    w.status = transition === "complete" ? "completed" : "cancelled";
    return Outcome.Done;
  }
  async runOperation(entity, operation, args, options) {
    this.calls.push({ entity, operation, args, options });
    const fn = this.operations[`${entity}.${operation}`];
    if (!fn) throw new ApplicationApiError(404, { error: "Unknown operation" }, `${entity}.${operation}`);
    return fn(args);
  }
  childrenOf(parent) { return [...this.workItems.values()].filter((w) => w.parent === parent); }
}

async function setup({ covered = true, operations } = {}) {
  const api = new FakeApi(operations ?? { "Claim.verifyCoverage": async () => ({ covered }) });
  const engine = await BpmnProcessEngine.create({
    api, store: new MemoryDocumentStore(), syncInterval: 0, timerPollInterval: 0, locks: { retryDelay: 10, maxTries: 20 },
    workItemTypes: { process: () => "ClaimHandling", task: () => "Task" }, log: { warn() {} },
  });
  await engine.deploy({ processKey: "property-claim", version: "1", bpmnXml: XML }, ADA);
  return { api, engine };
}
const claim = (id = "C-1") => ({ claim: { entity: "Claim", id } });

test("start: the process work item with its links, the service through the API, the task as a child work item with its assignment", async () => {
  const { api, engine } = await setup();
  const started = await engine.start({ processKey: "property-claim", businessRefs: claim(), input: { amount: 1200 } }, { ...ADA, idempotencyKey: "req-1" });
  assert.equal(started.status, "running");
  assert.equal(started.definitionVersion, "1");
  assert.equal(started.instanceId, started.workItemId, "the instance is its work item: one id");
  const own = api.workItems.get(started.workItemId);
  assert.deepEqual([own.type, own.process, own.parent ?? null], ["ClaimHandling", "property-claim@1", null]);
  assert.deepEqual(api.links, [{ workItemId: started.workItemId, name: "claim", ref: { entity: "Claim", id: "C-1" } }]);

  assert.equal(api.calls.length, 1);
  assert.deepEqual(api.calls[0].args, { id: "C-1" });
  assert.match(api.calls[0].options.idempotencyKey, new RegExp(`^${started.instanceId}:`));

  const [task] = api.childrenOf(started.workItemId);
  assert.deepEqual([task.type, task.element, task.title, task.status], ["Task", "AssessClaim", "Assess claim", "open"]);
  assert.equal(task.input.amount, 1200);
  assert.equal(task.input._mde, undefined, "the adapter's own record stays with the engine");
  assert.deepEqual(api.assignments, [{ workItemId: task.id, type: "Candidate", assignee: { kind: "role", id: "assessor" } }]);
  await engine.close();
});

test("start with the same idempotency key: the first start's instance, nothing made twice", async () => {
  const { api, engine } = await setup();
  const [a, b] = await Promise.all([
    engine.start({ processKey: "property-claim", businessRefs: claim() }, { ...ADA, idempotencyKey: "req-2" }),
    engine.start({ processKey: "property-claim", businessRefs: claim() }, { ...ADA, idempotencyKey: "req-2" }),
  ]);
  assert.equal(a.instanceId, b.instanceId);
  assert.equal(api.calls.length, 1);
  assert.equal([...api.workItems.values()].filter((w) => !w.parent).length, 1);
  await engine.close();
});

test("a completed task advances the instance once; a message correlated by business reference ends it; its work item is completed", async () => {
  const { api, engine } = await setup();
  const started = await engine.start({ processKey: "property-claim", businessRefs: claim("C-7") }, ADA);
  const [task] = api.childrenOf(started.workItemId);
  api.workItems.get(task.id).status = "completed";      // a person completed it, in the application
  assert.deepEqual(await engine.completeTask({ taskId: task.id, output: { assessment: "pay" } }, ADA), { advanced: true, instanceId: started.instanceId });
  assert.deepEqual(await engine.completeTask({ taskId: task.id, output: { assessment: "pay" } }, ADA), { advanced: false, instanceId: started.instanceId });
  assert.deepEqual(await engine.completeTask({ taskId: "not-a-task" }, ADA), { advanced: false });

  assert.deepEqual(await engine.message({ messageKey: "PaymentConfirmed", correlation: { claim: "C-999" } }, ADA), []);
  assert.deepEqual(await engine.message({ messageKey: "PaymentConfirmed", correlation: { claim: "C-7" }, payload: { paid: 1200 } }, ADA), [started.instanceId]);
  assert.equal((await engine.get(started.instanceId, ADA)).status, "completed");
  await engine.tasks.kick();
  assert.equal(api.workItems.get(started.workItemId).status, "completed");
  await engine.close();
});

test("the runtime's process consumer: a work item's completion, delivered twice, advances the task once", async () => {
  const { api, engine } = await setup();
  const consumer = new ProcessConsumer({ engine: async () => engine, available: () => true });
  const subscription = { id: "advance-process", on: ["work-item-completed"], do: { process: {} } };
  assert.equal(consumer.check(subscription), null);
  const started = await engine.start({ processKey: "property-claim", businessRefs: claim() }, ADA);
  const [task] = api.childrenOf(started.workItemId);
  const occurrence = { id: "ev-1", type: "work-item-completed", subject: { entity: "WorkItem", id: task.id }, actor: { id: "ana", name: "Ana" }, data: { output: { assessment: "pay" } } };
  await consumer.handle(occurrence, subscription);
  await consumer.handle(occurrence, subscription);
  const [saved] = await engine.server.dataStore.findInstances({ id: started.instanceId }, "full");
  assert.equal(saved.items.filter((i) => i.elementId === "PaymentConfirmed").length, 1);
  assert.equal(saved.data.assessment, "pay");
  await engine.close();
});

test("versions: a revision does not change; a running instance stays on its own; new starts take the latest", async () => {
  const { api, engine } = await setup();
  const first = await engine.start({ processKey: "property-claim", businessRefs: claim() }, ADA);
  await engine.deploy({ processKey: "property-claim", version: "1", bpmnXml: XML }, ADA);   // a repeat
  await assert.rejects(engine.deploy({ processKey: "property-claim", version: "1", bpmnXml: XML.replace("Assess claim", "Assess") }, ADA), /does not change/);
  await engine.deploy({ processKey: "property-claim", version: "2", bpmnXml: XML.replace('name="Assess claim"', 'name="Assess the claim"') }, ADA);
  const second = await engine.start({ processKey: "property-claim", businessRefs: claim("C-2") }, ADA);
  assert.equal(second.definitionVersion, "2");
  assert.equal(api.childrenOf(second.workItemId)[0].title, "Assess the claim");
  const pinned = await engine.start({ processKey: "property-claim", definitionVersion: "1", businessRefs: claim("C-3") }, ADA);
  assert.equal(api.childrenOf(pinned.workItemId)[0].title, "Assess claim");
  const [task] = api.childrenOf(first.workItemId);
  await engine.completeTask({ taskId: task.id }, ADA);
  const [saved] = await engine.server.dataStore.findInstances({ id: first.instanceId }, "full");
  assert.ok(!saved.source.includes("Assess the claim"), "the first instance runs the source it started with");
  await assert.rejects(engine.start({ processKey: "property-claim", definitionVersion: "9" }, ADA), /no deployed version 9/);
  await assert.rejects(engine.start({ processKey: "unknown" }, ADA), /No process unknown/);
  await engine.close();
});

test("cancel: the instance is terminated and kept; its open task and its own work item are cancelled", async () => {
  const { api, engine } = await setup();
  const started = await engine.start({ processKey: "property-claim", businessRefs: claim() }, ADA);
  const [task] = api.childrenOf(started.workItemId);
  await engine.cancel(started.instanceId, ADA);
  assert.equal((await engine.get(started.instanceId, ADA)).status, "cancelled");
  assert.equal(api.workItems.get(task.id).status, "cancelled");
  assert.equal(api.workItems.get(started.workItemId).status, "cancelled");
  await assert.rejects(engine.cancel("no-such-instance", ADA), /No process instance/);
  await engine.close();
});

test("a service the application refuses fails the start; the work item made for it is cancelled", async () => {
  const { api, engine } = await setup({ operations: { "Claim.verifyCoverage": async () => { throw new ApplicationApiError(422, { error: "policy lapsed" }, "Claim.verifyCoverage"); } } });
  await assert.rejects(engine.start({ processKey: "property-claim", businessRefs: claim() }, ADA), /policy lapsed/);
  const [own] = [...api.workItems.values()];
  assert.equal(own.status, "cancelled");
  await engine.close();
});

test("an uncovered claim ends at once: its work item is completed, no task made", async () => {
  const { api, engine } = await setup({ covered: false });
  const started = await engine.start({ processKey: "property-claim", businessRefs: claim() }, ADA);
  assert.equal(started.status, "completed");
  await engine.tasks.kick();
  assert.equal(api.childrenOf(started.workItemId).length, 0);
  assert.equal(api.workItems.get(started.workItemId).status, "completed");
  await engine.close();
});

test("a throw named after a business event the application declares is reported to it, once, after the save; any other stays in the engine", async () => {
  const { api, engine } = await setup();
  await engine.deploy({ processKey: "claim-notice", version: "1", bpmnXml: NOTICE }, ADA);
  const started = await engine.start({ processKey: "claim-notice", businessRefs: claim("C-5"), input: { number: "C-1005", other: "not a fact" } }, { ...ADA, correlationId: "corr-7" });
  assert.equal(started.status, "completed", "the engine's own throw (internal-ping) went nowhere and did not stop it");
  await engine.tasks.kick();
  await engine.tasks.kick();
  assert.equal(api.events.length, 1);
  const [{ event, options }] = api.events;
  assert.deepEqual([event.type, event.version, event.subject, event.data, event.correlationId], ["claim-assessed", 1, { entity: "Claim", id: "C-5" }, { number: "C-1005" }, "corr-7"]);
  assert.match(options.idempotencyKey, new RegExp(`^${started.instanceId}:`));
  assert.equal(event.causationId, options.idempotencyKey);
  await engine.close();
});

test("a message has one receiver: a correlation naming two waiting instances is refused; naming one, it reaches that one", async () => {
  const { api, engine } = await setup();
  const one = await engine.start({ processKey: "property-claim", businessRefs: claim("C-1") }, ADA);
  const two = await engine.start({ processKey: "property-claim", businessRefs: claim("C-1") }, ADA);
  for (const s of [one, two]) await engine.completeTask({ taskId: api.childrenOf(s.workItemId)[0].id }, ADA);
  await assert.rejects(engine.message({ messageKey: "PaymentConfirmed", correlation: { claim: "C-1" } }, ADA), /correlates 2 waiting instances/);
  assert.deepEqual(await engine.message({ messageKey: "PaymentConfirmed", correlation: { instanceId: two.instanceId } }, ADA), [two.instanceId]);
  assert.equal((await engine.get(one.instanceId, ADA)).status, "running", "the other still waits");
  await engine.close();
});

test("a work item runs one process: starting another on it is refused", async () => {
  const { api, engine } = await setup();
  const first = await engine.start({ processKey: "property-claim", businessRefs: claim() }, ADA);
  await assert.rejects(engine.start({ processKey: "property-claim", workItemId: first.workItemId, businessRefs: claim() }, ADA), /already runs \(or ran\) a process/);
  await engine.close();
});
