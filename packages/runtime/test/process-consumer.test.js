// The process consumer (src/process/ProcessConsumer.ts): `do: { process }` subscriptions, as the design
// schema shapes them, reach whatever process engine the application provides.
import test from "node:test";
import assert from "node:assert/strict";
import { ProcessConsumer } from "../src/process/ProcessConsumer.ts";

function recorder() {
  const calls = [];
  const engine = {
    start: async (request, caller) => { calls.push(["start", request, caller]); return { instanceId: "i1" }; },
    message: async (request, caller) => { calls.push(["message", request, caller]); return ["i1"]; },
    completeTask: async (request, caller) => { calls.push(["completeTask", request, caller]); return { advanced: true }; },
  };
  return { calls, consumer: new ProcessConsumer({ engine: async () => engine, available: () => true }) };
}
const occurrence = (subject, data = {}) => ({ id: "ev-9", type: "t", subject, actor: { id: "ada", name: "Ada" }, data, correlationId: "corr-1" });
const sub = (process) => ({ id: "s", on: ["t"], do: { process } });

test("process consumer: without a process engine, a process subscription does not start", () => {
  const consumer = new ProcessConsumer({ engine: async () => { throw new Error("none"); }, available: () => false });
  assert.match(consumer.check(sub({ start: "p" })), /needs a process engine: the application provides Component.ProcessEngine/);
  const { consumer: ok } = recorder();
  assert.equal(ok.check(sub({ start: "p" })), null);
  assert.match(ok.check(sub({ start: "p", message: "m" })), /not both/);
  assert.match(ok.check(sub({ correlate: "subject" })), /goes with a message/);
});

test("process consumer: start about the subject, one start per occurrence", async () => {
  const { calls, consumer } = recorder();
  await consumer.handle(occurrence({ entity: "Claim", id: "C-1" }, { amount: 5 }), sub({ start: "property-claim" }));
  const [[action, request, caller]] = calls;
  assert.equal(action, "start");
  assert.deepEqual(request.businessRefs, { claim: { entity: "Claim", id: "C-1" } });
  assert.deepEqual(request.input, { amount: 5 });
  assert.deepEqual(caller, { principalId: "ada", correlationId: "corr-1", idempotencyKey: "ev-9" });
});

test("process consumer: a message correlated by the subject, or by a fact's record", async () => {
  const { calls, consumer } = recorder();
  await consumer.handle(occurrence({ entity: "Claim", id: "C-1" }), sub({ message: "PaymentConfirmed", correlate: "subject" }));
  await consumer.handle(occurrence({ entity: "Assignment", id: "a1" }, { belongsTo: { id: "p7", label: "Apollo" } }), sub({ message: "AssignmentMade", correlate: "belongsTo" }));
  assert.deepEqual(calls.map(([, r]) => [r.messageKey, r.correlation]), [["PaymentConfirmed", { claim: "C-1" }], ["AssignmentMade", { belongsTo: "p7" }]]);
  await assert.rejects(consumer.handle(occurrence({ entity: "Assignment", id: "a1" }), sub({ message: "AssignmentMade", correlate: "belongsTo" })), /has no belongsTo/);
});

test("process consumer: `{}` on a work item's completion completes the user task, with its output", async () => {
  const { calls, consumer } = recorder();
  await consumer.handle(occurrence({ entity: "WorkItem", id: "w1" }, { output: { decision: "pay" } }), sub({}));
  assert.deepEqual(calls[0].slice(0, 2), ["completeTask", { taskId: "w1", output: { decision: "pay" } }]);
});
