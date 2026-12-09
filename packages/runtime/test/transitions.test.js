// An entity's transitions (src/meta/transitions.ts): one operation to one state is named by the
// operation; to several states, one transition per target, whatever their number and order; and an
// update moves the state only by the transitions its operation names (EntityClass.assertStateChange).
import test from "node:test";
import assert from "node:assert/strict";
import { transitionsOf } from "../src/meta/transitions.ts";
import { EntityClass } from "../src/entity/EntityClass.ts";

const requestFlow = [
  { operation: "update", from: "Draft", to: "Submitted" },
  { operation: "update", from: "Submitted", to: "Manager Approved" },
  { operation: "update", from: "Manager Approved", to: "confirmed" },
  { operation: "update", from: "Draft", to: "Cancelled" },
  { operation: "update", from: "Submitted", to: "Cancelled" },
  { operation: "withdraw", from: "Submitted", to: "Draft" },
];

test("an operation that reaches more than two states keeps a transition for each", () => {
  const t = transitionsOf(requestFlow);
  assert.deepEqual(Object.keys(t).sort(), ["updateCancelled", "updateConfirmed", "updateManagerApproved", "updateSubmitted", "withdraw"]);
  assert.deepEqual(t.updateCancelled, { from: ["Draft", "Submitted"], to: "Cancelled", operation: "update" }, "a target reached from several states is one transition");
  assert.equal(t.withdraw.operation, "withdraw");
});

test("a target's name part starts with a capital, so a lower-case state is found too", () => {
  assert.ok(transitionsOf(requestFlow).updateConfirmed);
});

test("the same move listed twice, or from a list of states, is one transition", () => {
  const t = transitionsOf([{ operation: "approve", from: ["Open", "Held"], to: "Approved" }, { operation: "approve", from: "Open", to: "Approved" }]);
  assert.deepEqual(t, { approve: { from: ["Open", "Held"], to: "Approved", operation: "approve" } });
});

test("an update moves the state only by a transition its operation names, not by a look-alike name", () => {
  const transitions = { ...transitionsOf(requestFlow), updateStatusNote: { from: ["Draft"], to: "Archived", operation: "updateStatusNote" } };
  const entity = { name: "AssignmentRequest", stateAttribute: "status", transitions, attributes: {}, operations: {}, rules: {} };
  const cls = Object.create(EntityClass.prototype);
  Object.defineProperty(cls, "entity", { value: entity });
  assert.doesNotThrow(() => cls.assertStateChange({ status: "Submitted" }, { status: "Manager Approved" }, "update"));
  assert.doesNotThrow(() => cls.assertStateChange({ status: "Manager Approved" }, { status: "confirmed" }, "update"), "the third and later targets too");
  assert.throws(() => cls.assertStateChange({ status: "Draft" }, { status: "confirmed" }, "update"), /cannot move from Draft to confirmed/);
  assert.throws(() => cls.assertStateChange({ status: "Draft" }, { status: "Archived" }, "update"), /cannot move/, "updateStatusNote is another operation's");
});
