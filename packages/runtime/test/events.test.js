// Business events (src/events/; docs/business-events.md): the catalog, the recorder, the outbox,
// the subscriptions and the dispatcher, on an in-memory JSON store.
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { JsonStore } from "../src/store/JsonStore.ts";
import { BusinessEvents } from "../src/events/BusinessEvents.ts";
import { EventCatalog } from "../src/events/EventCatalog.ts";
import { WebhookConsumer } from "../src/events/WebhookConsumer.ts";
import { DeliveryStatus } from "../src/events/DeliveryStatus.ts";

const crud = { create: { action: "create" }, update: { action: "update" }, delete: { action: "delete" }, get: { action: "get" }, list: { action: "list" } };
const entities = new Map([
  ["Employee", { name: "Employee", key: "id", attributes: { id: { type: "uuid" }, fullName: { type: "string" }, endDate: { type: "date" } }, operations: crud }],
  ["Assignment", { name: "Assignment", key: "id", attributes: { id: { type: "uuid" }, assigns: { type: "reference", entity: "Employee" }, percent: { type: "number" } }, operations: { ...crud, approve: { action: "method", method: "approve" } } }],
]);
const useCases = new Map([["staff-project", {}]]);
const events = {
  "assignment-made": { title: "Assignment Made", subject: "Assignment", on: ["Assignment.create"], facts: ["assigns", "percent"], version: 1 },
  "employee-left": { title: "Employee Left", subject: "Employee", on: ["Employee.update"], when: { endDate: { condition: "present" } }, changed: ["endDate"], facts: ["fullName", "endDate"], version: 1 },
  "assignment-approved": { title: "Assignment Approved", subject: "Assignment", on: ["Assignment.approve"], raisedBy: "code", facts: ["percent"], version: 1 },
  "project-staffed": { title: "Project Staffed", subject: "Assignment", on: ["use-case:staff-project"], facts: ["percent"], version: 1 },
};
const principal = { id: "u-1", name: "Maya", roles: ["coordinator"] };
const op = (entity, operation, action, record, changed = Object.keys(record)) => ({ entity, operation, action, id: record.id, record, changed, input: {}, at: "2026-10-19T10:00:00.000Z" });
const tx = (operations, operation = "x") => ({ id: "tx-1", operation, principal, operations });

function setup({ subscriptions = {}, handlers = {}, now, setting, maxAttempts } = {}) {
  const store = new JsonStore({ entities }, null);
  const clock = { at: now ?? new Date("2026-10-19T10:00:05.000Z") };
  const be = new BusinessEvents({
    events, subscriptions, entities, useCases, store, source: "test-app", handlers, setting,
    labelOf: async (entity, id) => `${entity} ${id}`,
    dispatch: { sender: "s1", settleMs: 0, leaseSeconds: 60, maxAttempts: maxAttempts ?? 3, now: () => clock.at },
  });
  return { store, be, clock, record: (data, raised) => store.transaction(() => be.record(data, raised)) };
}

// ---- the catalog ----

test("catalog: a design that does not hold is refused, every problem named", () => {
  assert.throws(() => new EventCatalog({ entities, useCases, events: {
    a: { title: "A", subject: "Nobody", on: ["Employee.create"], facts: [], version: 1 },
    b: { title: "B", subject: "Employee", on: ["Employee.fire"], facts: ["salary"], version: 1 },
    c: { title: "C", subject: "Employee", on: ["use-case:none"], facts: [], version: 0 },
  }, subscriptions: {
    s1: { on: ["nothing"], do: { handler: "h" } },
    s2: { on: ["b"], when: { percent: 1 }, do: { handler: "h", webhook: "w" } },
  } }), (e) => [
    /a: its subject Nobody/, /Employee\.fire, which is not one of Employee's operations/, /fact salary is not an attribute/,
    /use-case:none, which is not a designed use case/, /version must be/, /s1: on nothing, which is not a declared event/,
    /s2: do names handler, webhook/, /s2: when reads percent, which not every event/,
  ].every((re) => re.test(e.message)));
});

// ---- recording ----

test("recorder: an operation's events, with their facts and labels, once per subject, in the outbox", async () => {
  const { be, record } = setup();
  const made = await record(tx([
    op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 60 }),
    op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 60 }),
    op("Employee", "update", "update", { id: "e1", fullName: "Maya", endDate: null }, ["fullName"]),
  ]));
  assert.equal(made.length, 1, "once per subject; the update set no end date");
  const [o] = made;
  assert.deepEqual([o.type, o.version, o.source, o.subject, o.actor, o.causationId, o.transactionId, o.seq], ["assignment-made", 1, "test-app", { entity: "Assignment", id: "a1", label: "Assignment a1" }, { id: "u-1", name: "Maya" }, "op:Assignment.create", "tx-1", 1]);
  assert.deepEqual(o.data, { assigns: { id: "e1", label: "Employee e1" }, percent: 60 });
  assert.equal((await be.outbox.occurrence(o.id)).type, "assignment-made");
  await assert.rejects(be.outbox.append(o), /append-only/);
});

test("recorder: when and changed decide whether it happened", async () => {
  const { record } = setup();
  assert.equal((await record(tx([op("Employee", "update", "update", { id: "e1", fullName: "Maya", endDate: "2026-12-31" }, ["fullName"])]))).length, 0, "the end date did not change");
  const left = await record(tx([op("Employee", "update", "update", { id: "e1", fullName: "Maya", endDate: "2026-12-31" }, ["endDate"])]));
  assert.deepEqual(left.map((o) => [o.type, o.data.endDate]), [["employee-left", "2026-12-31"]]);
});

test("recorder: raised by code only as declared; a use case's event when it commits", async () => {
  const { record, store, be } = setup();
  const approved = await record(tx([]), [{ type: "assignment-approved", entity: "Assignment", operation: "approve", record: { id: "a1", percent: 80 } }]);
  assert.deepEqual(approved.map((o) => [o.type, o.causationId, o.data.percent]), [["assignment-approved", "code:Assignment.approve", 80]]);
  await assert.rejects(record(tx([]), [{ type: "made-up", entity: "Assignment", operation: "approve", record: { id: "a1" } }]), /does not declare/);
  await assert.rejects(record(tx([]), [{ type: "assignment-approved", entity: "Assignment", operation: "update", record: { id: "a1" } }]), /does not let that operation raise/);
  await assert.rejects(record(tx([]), [{ type: "assignment-approved", entity: "Assignment", operation: "approve", record: { id: "a1" }, facts: { secret: 1 } }]), /facts it does not declare: secret/);
  const before = await be.outbox.lastSeq();
  await assert.rejects(store.transaction(async () => { await be.record(tx([op("Assignment", "create", "create", { id: "a9", assigns: "e1", percent: 5 })])); throw new Error("the change failed"); }));
  assert.equal(await be.outbox.lastSeq(), before, "a rolled-back transaction recorded nothing");
  const staffed = await record(tx([op("Assignment", "create", "create", { id: "a2", assigns: "e2", percent: 50 })], "staff-project"));
  assert.deepEqual(staffed.map((o) => o.type).sort(), ["assignment-made", "project-staffed"]);
});

// ---- delivery ----

test("dispatcher: delivered to the handler; skipped when the subscription's when does not match", async () => {
  const seen = [];
  const handlers = { async onAssignment(o) { seen.push(o.data.percent); } };
  const { be, record } = setup({ handlers, subscriptions: {
    big: { on: ["assignment-made"], when: { percent: { condition: "atLeast", value: 50 } }, do: { handler: "onAssignment" } },
  } });
  await be.start();
  be.stop();
  await record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 60 })]));
  await record(tx([op("Assignment", "create", "create", { id: "a2", assigns: "e2", percent: 10 })]));
  const result = await be.dispatcher.drain();
  assert.deepEqual([result.delivered, result.skipped], [1, 1]);
  assert.deepEqual(seen, [60]);
  assert.deepEqual((await be.outbox.deliveries("big")).map((d) => d.status), [DeliveryStatus.Delivered, DeliveryStatus.Skipped]);
  assert.equal((await be.dispatcher.drain()).delivered, 0, "nothing is delivered twice");
});

test("dispatcher: a failure is retried after its backoff, in order per subject, every attempt recorded; dead after the last", async () => {
  let fail = true;
  const seen = [];
  const handlers = { async h(o) { if (fail) throw new Error("down"); seen.push(o.subject.id + ":" + o.data.percent); } };
  const { be, record, clock } = setup({ handlers, maxAttempts: 2, subscriptions: { s: { on: ["assignment-made"], do: { handler: "h" } } } });
  await be.start(); be.stop();
  await record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 1 })]));
  assert.equal((await be.dispatcher.drain()).failed, 1);
  const [d] = await be.outbox.deliveries("s");
  assert.equal(d.status, DeliveryStatus.Failed);
  assert.equal(d.lastError, "down");
  assert.equal(Date.parse(d.nextAttemptAt) - clock.at.getTime(), 60_000, "the first backoff is a minute");
  assert.equal((await be.dispatcher.drain()).failed, 0, "not due yet");
  clock.at = new Date(clock.at.getTime() + 61_000);
  assert.equal((await be.dispatcher.drain()).dead, 1, "dead after the last attempt");
  assert.equal((await be.outbox.attempts("s", d.eventId)).length, 2, "both attempts recorded");
  fail = false;
  assert.equal(await be.outbox.retry("s", d.eventId, clock.at), true, "an administrator's retry");
  assert.equal((await be.dispatcher.drain()).delivered, 1);
  assert.deepEqual(seen, ["a1:1"]);
});

test("dispatcher: a later occurrence of a subject waits while an earlier one is unfinished", async () => {
  let fail = true;
  const seen = [];
  const handlers = { async h(o) { if (fail && o.data.percent === 1) throw new Error("down"); seen.push(o.data.percent); } };
  const { be, record, store, clock } = setup({ handlers, subscriptions: { s: { on: ["assignment-made", "employee-left"], do: { handler: "h" } } } });
  await be.start(); be.stop();
  // Two occurrences of the same subject (two transactions), and one of another subject.
  await record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 1 })]));
  await store.transaction(() => be.outbox.append({ id: "evt_manual", type: "assignment-made", version: 1, source: "t", subject: { entity: "Assignment", id: "a1" }, occurredAt: clock.at.toISOString(), recordedAt: clock.at.toISOString(), actor: null, causationId: "test", data: { percent: 2 } }));
  await record(tx([op("Assignment", "create", "create", { id: "a2", assigns: "e2", percent: 3 })]));
  await be.dispatcher.drain();
  assert.deepEqual(seen, [3], "a1's second waits for its first; a2 goes on");
  fail = false;
  clock.at = new Date(clock.at.getTime() + 61_000);
  await be.dispatcher.drain();
  assert.deepEqual(seen, [3, 1, 2], "then a1's, in order");
});

test("dispatcher: one sender per delivery; a crashed sender's lease runs out, and its late finish changes nothing", async () => {
  const { be, record, clock } = setup({ subscriptions: { s: { on: ["assignment-made"], do: { handler: "h" } } }, handlers: { async h() {} } });
  await be.start(); be.stop();
  await record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 1 })]));
  const claim = (sender) => be.outbox.claim({ subscriptionId: "s", types: ["assignment-made"], fromSeq: 1, sender, leaseSeconds: 60, limit: 10, settleMs: 0, now: clock.at });
  const [mine] = await claim("A");
  assert.equal(mine.delivery.status, DeliveryStatus.Running);
  assert.deepEqual(await claim("B"), [], "held by A");
  clock.at = new Date(clock.at.getTime() + 61_000);
  const [taken] = await claim("B");
  assert.equal(taken.delivery.attempts, 2, "B claims it again, as a new attempt");
  const late = await be.outbox.finish({ subscriptionId: "s", eventId: mine.occurrence.id, sender: "A", status: DeliveryStatus.Delivered, startedAt: clock.at.toISOString(), now: clock.at });
  assert.equal(late, false, "A no longer holds it");
  assert.equal((await be.outbox.deliveries("s"))[0].claimedBy, "B");
  const attempts = await be.outbox.attempts("s", mine.occurrence.id);
  assert.match(attempts[0].error, /lease lost/);
});

test("webhook: posts the occurrence, signed, with its id; a non-2xx answer is a failure", async () => {
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push({ url, init }); return new Response(null, { status: sent.length === 1 ? 200 : 503 }); };
  const setting = (n) => ({ EVENT_WEBHOOK_PAYROLL_URL: "https://payroll.example/hook", EVENT_WEBHOOK_PAYROLL_SECRET: "s3cret" })[n];
  const consumer = new WebhookConsumer({ setting, fetchImpl });
  const sub = { id: "s", on: ["assignment-made"], do: { webhook: "payroll" } };
  assert.equal(consumer.check(sub), null);
  assert.match(consumer.check({ ...sub, do: { webhook: "billing" } }), /EVENT_WEBHOOK_BILLING_URL and EVENT_WEBHOOK_BILLING_SECRET/);
  const occurrence = { id: "evt_1", type: "assignment-made", data: { percent: 1 } };
  await consumer.handle(occurrence, sub);
  const { url, init } = sent[0];
  assert.equal(url, "https://payroll.example/hook");
  assert.equal(init.headers["X-MDE-Event-Id"], "evt_1");
  assert.equal(init.headers["X-MDE-Signature"], `sha256=${createHmac("sha256", "s3cret").update(init.body).digest("hex")}`);
  await assert.rejects(consumer.handle(occurrence, sub), /answered 503/);
});

test("subscriptions: a new one begins at the end (or the start); an unrealized action waits inactive; a missing handler stops the start", async () => {
  const { be, record } = setup({ handlers: { async h() {} }, subscriptions: {} });
  await record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 1 })]));
  const later = setup({ handlers: { async h() {} }, subscriptions: {
    fresh: { on: ["assignment-made"], do: { handler: "h" } },
    replay: { on: ["assignment-made"], from: "start", do: { handler: "h" } },
    mail: { on: ["assignment-made"], do: { notify: "tell-them" } },
  } });
  await later.record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 1 })]));
  const warnings = [];
  await later.be.start({ warn: (m) => warnings.push(m) }); later.be.stop();
  const states = Object.fromEntries((await later.be.outbox.subscriptionStates()).map((s) => [s.id, s.fromSeq]));
  assert.deepEqual(states, { fresh: 2, replay: 1 });
  assert.match(warnings[0], /mail: "notify" is not realized/);
  const broken = setup({ handlers: {}, subscriptions: { s: { on: ["assignment-made"], do: { handler: "missing" } } } });
  await assert.rejects(broken.be.start(), /the handler missing is not a method/);
  void be;
});

// ---- borrowed from OWF (mde specs/design/framework/inbox-outbox-policies.md §1) ----

test("dispatcher: a consumer that gives up makes the delivery dead at once; a failed or dead one can be discarded, for good", async () => {
  const { DeliveryGiveUp } = await import("../src/events/DeliveryGiveUp.ts");
  const handlers = { async refuse() { throw new DeliveryGiveUp("the receiver refused it"); }, async down() { throw new Error("down"); } };
  const { be, record, clock } = setup({ handlers, maxAttempts: 8, subscriptions: {
    r: { on: ["assignment-made"], do: { handler: "refuse" } },
    d: { on: ["assignment-made"], do: { handler: "down" } },
  } });
  await be.start(); be.stop();
  await record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 1 })]));
  const result = await be.dispatcher.drain();
  assert.deepEqual([result.dead, result.failed], [1, 1], "given up: dead on its first attempt, not after the eighth");
  const [given] = await be.outbox.deliveries("r");
  assert.equal(given.status, DeliveryStatus.Dead);
  assert.match(given.lastError, /^gave up: the receiver refused it/);
  assert.equal(DeliveryGiveUp.is(Object.assign(new Error("x"), { name: "DeliveryGiveUp" })), true, "known by its name too, from another copy");

  const [failed] = await be.outbox.deliveries("d");
  assert.equal(await be.outbox.discard("d", failed.eventId, clock.at), true, "a failed one discarded");
  assert.equal((await be.outbox.deliveries("d"))[0].status, DeliveryStatus.Discarded);
  clock.at = new Date(clock.at.getTime() + 3_600_000);
  assert.equal((await be.dispatcher.drain()).failed, 0, "never tried again");
  assert.equal(await be.outbox.discard("d", failed.eventId, clock.at), false, "a discarded one is not discarded again");
  assert.equal(await be.outbox.retry("d", failed.eventId, clock.at), false, "nor retried");
  assert.equal(await be.outbox.discard("r", given.eventId, clock.at), true, "a dead one discarded");

  await record(tx([op("Assignment", "create", "create", { id: "a1", assigns: "e1", percent: 2 })]));
  assert.equal((await be.dispatcher.drain()).failed, 1, "a discarded delivery doesn't hold back the subject's next occurrence");
});

test("webhook: sends the occurrence's correlation id; a 4xx refusal is given up, a 408, 429 or 5xx is retried", async () => {
  const { DeliveryGiveUp } = await import("../src/events/DeliveryGiveUp.ts");
  const statuses = [200, 400, 404, 408, 429, 503];
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push(init); return new Response(null, { status: statuses[sent.length - 1] }); };
  const setting = (n) => ({ EVENT_WEBHOOK_PAYROLL_URL: "https://payroll.example/hook", EVENT_WEBHOOK_PAYROLL_SECRET: "s3cret" })[n];
  const consumer = new WebhookConsumer({ setting, fetchImpl });
  const sub = { id: "s", on: ["assignment-made"], do: { webhook: "payroll" } };
  await consumer.handle({ id: "evt_1", type: "assignment-made", data: {}, correlationId: "req-42" }, sub);
  assert.equal(sent[0].headers["X-Correlation-Id"], "req-42");
  const outcome = async () => { try { await consumer.handle({ id: "evt_2", type: "assignment-made", data: {} }, sub); return "ok"; } catch (e) { return DeliveryGiveUp.is(e) ? "gave up" : "retry"; } };
  assert.deepEqual([await outcome(), await outcome(), await outcome(), await outcome(), await outcome()], ["gave up", "gave up", "retry", "retry", "retry"]);
  assert.equal("X-Correlation-Id" in sent[1].headers, false, "none when the occurrence has none");
});
