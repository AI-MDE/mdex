// Business events through the engine (docs/business-events.md §3): recorded in the transaction of
// the change that produced them, undone with it, raised by an operation's code by name, and
// delivered once the transaction has committed.
import test from "node:test";
import assert from "node:assert/strict";
import { JsonStore } from "../src/store/JsonStore.ts";
import { Engine } from "../src/engine/Engine.ts";
import { SYSTEM } from "../src/engine/Caller.ts";
import { BusinessEvents } from "../src/events/BusinessEvents.ts";
import { DeliveryStatus } from "../src/events/DeliveryStatus.ts";
import { EntityClass } from "../src/entity/EntityClass.ts";

const crud = { create: { action: "create" }, update: { action: "update" }, delete: { action: "delete" }, get: { action: "get" }, list: { action: "list" } };

function setup({ approve, handlers = {} } = {}) {
  const entities = Object.assign(new Map([
    ["Employee", { name: "Employee", key: "id", display: "fullName", attributes: { id: { type: "string" }, fullName: { type: "string" }, endDate: { type: "date" } }, operations: crud }],
    ["Assignment", { name: "Assignment", key: "id", attributes: { id: { type: "string" }, assigns: { type: "reference", entity: "Employee" }, percent: { type: "number" } }, operations: { ...crud, approve: { action: "method", method: "approve" } } }],
  ]), { sourceFiles: new Map(), entityClasses: new Map([["Assignment", class Assignment extends EntityClass { approve(record, ctx) { return approve(record, ctx); } }]]) });
  const store = new JsonStore({ entities }, null);
  let engine;
  const be = new BusinessEvents({
    entities, store, source: "test-app", handlers,
    events: {
      "assignment-made": { title: "Assignment Made", subject: "Assignment", on: ["Assignment.create"], facts: ["assigns", "percent"], version: 1 },
      "employee-left": { title: "Employee Left", subject: "Employee", on: ["Employee.update"], when: { endDate: { condition: "present" } }, changed: ["endDate"], facts: ["fullName", "endDate"], version: 1 },
      "assignment-approved": { title: "Assignment Approved", subject: "Assignment", on: ["Assignment.approve"], raisedBy: "code", facts: ["percent"], version: 1 },
    },
    subscriptions: { "tell-payroll": { on: ["employee-left"], do: { handler: "onEmployeeLeft" } } },
    labelOf: async (entity, id, record) => engine.businessLabel(entity, record ?? await store.get(entity, id)),
    dispatch: { sender: "s1", settleMs: 0 },
  });
  engine = new Engine({ entities, store, events: be });
  return { engine, store, be };
}

test("engine: a change's event is recorded with it, its references labelled; a rolled-back change records none", async () => {
  const { engine, be } = setup();
  await engine.create("Employee", { id: "e1", fullName: "Ana Lima" }, SYSTEM);
  await engine.create("Assignment", { id: "a1", assigns: "e1", percent: 50 }, SYSTEM);
  const [made] = await be.outbox.occurrences({ type: "assignment-made" });
  assert.equal(made.subject.id, "a1");
  assert.deepEqual(made.data.assigns, { id: "e1", label: "Ana Lima" });
  assert.equal(made.causationId, "op:Assignment.create");

  await assert.rejects(engine.transaction(SYSTEM, async () => {
    await engine.create("Assignment", { id: "a2", assigns: "e1", percent: 20 }, SYSTEM);
    throw new Error("no");
  }));
  assert.equal((await be.outbox.occurrences({ type: "assignment-made" })).length, 1);
  assert.equal(await be.outbox.lastSeq(), 1);
});

test("engine: an update is the event only when its `when` holds and a `changed` attribute changed", async () => {
  const { engine, be } = setup();
  await engine.create("Employee", { id: "e1", fullName: "Ana Lima" }, SYSTEM);
  await engine.update("Employee", "e1", { fullName: "Ana M. Lima" }, SYSTEM);
  assert.equal((await be.outbox.occurrences({ type: "employee-left" })).length, 0);
  await engine.update("Employee", "e1", { endDate: "2026-12-31" }, SYSTEM);
  const [left] = await be.outbox.occurrences({ type: "employee-left" });
  assert.equal(left.subject.label, "Ana M. Lima");
  assert.equal(left.data.endDate, "2026-12-31");
});

test("engine: an operation's code raises a declared event by name; an undeclared one rolls its transaction back", async () => {
  let raise = "assignment-approved";
  const { engine, store, be } = setup({
    approve: async (record, ctx) => {
      await store.put("Assignment", record.id, { ...record, percent: 60 });
      ctx.events.record(raise, record, { percent: 60 });
      return { approved: true };
    },
  });
  await engine.create("Employee", { id: "e1", fullName: "Ana Lima" }, SYSTEM);
  await engine.create("Assignment", { id: "a1", assigns: "e1", percent: 50 }, SYSTEM);
  await engine.run("Assignment", "approve", { id: "a1" }, SYSTEM);
  const [approved] = await be.outbox.occurrences({ type: "assignment-approved" });
  assert.equal(approved.data.percent, 60);
  assert.equal(approved.causationId, "code:Assignment.approve");

  raise = "assignment-cancelled";
  await assert.rejects(engine.run("Assignment", "approve", { id: "a1" }, SYSTEM), /does not declare/);
  assert.equal((await be.outbox.occurrences({ type: "assignment-approved" })).length, 1);
});

test("engine: an event raised in a failed inner transaction is undone with it", async () => {
  const { engine, be } = setup({ approve: async (record, ctx) => { ctx.events.record("assignment-approved", record); throw new Error("refused"); } });
  await engine.create("Employee", { id: "e1", fullName: "Ana Lima" }, SYSTEM);
  await engine.transaction(SYSTEM, async () => {
    await engine.create("Assignment", { id: "a1", assigns: "e1", percent: 50 }, SYSTEM);
    await assert.rejects(engine.run("Assignment", "approve", { id: "a1" }, SYSTEM));
  });
  assert.equal((await be.outbox.occurrences({ type: "assignment-approved" })).length, 0);
  assert.equal((await be.outbox.occurrences({ type: "assignment-made" })).length, 1);
});

test("engine: once committed, a subscription's handler gets the occurrence", async () => {
  const got = [];
  const { engine, be } = setup({ handlers: { onEmployeeLeft: async (occurrence) => { got.push(occurrence.subject.id); } } });
  await be.start({ intervalSeconds: 3600 });
  try {
    await engine.create("Employee", { id: "e1", fullName: "Ana Lima" }, SYSTEM);
    await engine.update("Employee", "e1", { endDate: "2026-12-31" }, SYSTEM);
    await be.dispatcher.drain();
    assert.deepEqual(got, ["e1"]);
    const [delivery] = await be.outbox.deliveries("tell-payroll");
    assert.equal(delivery.status, DeliveryStatus.Delivered);
  } finally { be.stop(); }
});
