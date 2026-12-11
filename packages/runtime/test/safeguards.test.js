// The engine's and the stores' safeguards: what a request can no longer get round (a conditional
// grant met by its own patch, a state moved without its transition, a value of the wrong type, a
// label of a record it may not read), what a read outside a transaction sees, and who may link a
// record to a user who already exists.
import test from "node:test";
import assert from "node:assert/strict";
import { JsonStore } from "../src/store/JsonStore.ts";
import { createEngine } from "../src/engine/Engine.ts";
import { UserProvisioner, MemoryUserStore } from "@omnibuilder/auth";

const ops = { create: { action: "create" }, update: { action: "update" }, get: { action: "get" }, list: { action: "list" } };
function engineFor(definitions, options = {}) {
  const entities = Object.assign(new Map(definitions.map((d) => [d.name, { key: "id", transitions: {}, relationships: {}, rules: {}, operations: ops, ...d }])), { entityClasses: new Map() });
  const store = new JsonStore({ entities });
  return { engine: createEngine({ entities, store, ...options }), store };
}
const as = (...roles) => ({ principal: { id: `u-${roles.join("-")}`, name: "Someone", roles } });

test("a conditional grant holds on the stored record, not only on the patch's result", async () => {
  const { engine } = engineFor([{
    name: "Doc",
    attributes: { id: { type: "uuid", generated: true }, status: { type: "string" }, title: { type: "string" } },
    rules: { isDraft: { when: { status: "Draft" } } },
    authorization: { create: { editor: "Yes" }, update: { editor: { value: "Conditional", rule: "isDraft" } }, get: { editor: "Yes" }, list: { editor: "Yes" } },
  }]);
  const draft = await engine.create("Doc", { status: "Draft", title: "a" });
  const submitted = await engine.create("Doc", { status: "Submitted", title: "b" });
  assert.equal((await engine.update("Doc", draft.id, { title: "c" }, as("editor"))).title, "c");
  await assert.rejects(engine.update("Doc", submitted.id, { status: "Draft", title: "x" }, as("editor")), (e) => e.status === 403, "the patch cannot meet the grant itself");
  await assert.rejects(engine.run("Doc", "update", { id: submitted.id, data: { status: "Draft" } }, as("editor")), (e) => e.status === 403);
  await assert.rejects(engine.update("Doc", draft.id, { status: "Submitted" }, as("editor")), (e) => e.status === 403, "nor leave the state the grant holds in");
});

const request = {
  name: "Req", stateAttribute: "status", states: { initial: "Draft", values: ["Draft", "Submitted", "Approved"] },
  attributes: {
    id: { type: "uuid", generated: true }, status: { type: "enum", values: ["Draft", "Submitted", "Approved"] },
    share: { type: "number" }, due: { type: "date" }, at: { type: "datetime" }, urgent: { type: "boolean" },
  },
  operations: { ...ops, submit: { action: "transition", transition: "submit" }, approve: { action: "transition", transition: "approve" } },
  transitions: { submit: { from: ["Draft"], to: "Submitted" }, approve: { from: ["Submitted"], to: "Approved" } },
};

test("the state starts at its initial value and moves only by its transitions", async () => {
  const { engine } = engineFor([request]);
  const r = await engine.create("Req", {});
  assert.equal(r.status, "Draft");
  await assert.rejects(engine.update("Req", r.id, { status: "Approved" }), (e) => e.status === 400 && /cannot move from Draft to Approved/.test(e.message));
  await engine.run("Req", "submit", { id: r.id });
  assert.equal((await engine.run("Req", "approve", { id: r.id })).status, "Approved");
});

test("an update moves the state where the design names the update as the transition", async () => {
  const { engine } = engineFor([{ ...request, transitions: { update: { from: ["Draft"], to: "Submitted" } }, operations: ops }]);
  const r = await engine.create("Req", {});
  assert.equal((await engine.update("Req", r.id, { status: "Submitted" })).status, "Submitted");
  await assert.rejects(engine.update("Req", r.id, { status: "Draft" }), (e) => e.status === 400);
});

test("values are of their designed types; a number or a boolean sent as text is stored as one", async () => {
  const { engine } = engineFor([request]);
  for (const [attribute, value] of [["status", "Bogus"], ["share", "abc"], ["due", "not a date"], ["due", "2026-02-30"], ["at", "soon"], ["urgent", "maybe"]]) {
    await assert.rejects(engine.create("Req", { [attribute]: value }), (e) => e.status === 400, `${attribute}: ${value}`);
  }
  const r = await engine.create("Req", { share: "60", urgent: "true", due: "2026-02-28", at: "2026-02-28T10:00:00Z" });
  assert.equal(r.share, 60);
  assert.equal(r.urgent, true);
});

test("a read outside a transaction sees only what is committed", async () => {
  const { engine } = engineFor([{ name: "Note", attributes: { id: { type: "uuid", generated: true }, text: { type: "string" } } }]);
  const kept = await engine.create("Note", { text: "kept" });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const open = engine.transaction(as(), async (tx) => {
    await tx.run("Note", "create", { data: { text: "uncommitted" } });
    await tx.run("Note", "update", { id: kept.id, data: { text: "changed" } });
    await gate;
    throw new Error("rolled back");
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual((await engine.list("Note", undefined, { bypass: true })).map((n) => n.text), ["kept"], "not the open transaction's changes");
  release();
  await assert.rejects(open, /rolled back/);
  assert.deepEqual((await engine.list("Note", undefined, { bypass: true })).map((n) => n.text), ["kept"]);
});

test("a nested transaction's failure undoes its own changes only", async () => {
  const { engine } = engineFor([{ name: "Note", attributes: { id: { type: "uuid", generated: true }, text: { type: "string" } } }]);
  await engine.transaction({ bypass: true }, async (tx) => {
    await tx.run("Note", "create", { data: { text: "one" } });
    await assert.rejects(engine.transaction({ bypass: true }, async (inner) => { await inner.run("Note", "create", { data: { text: "two" } }); throw new Error("no"); }));
    await tx.run("Note", "create", { data: { text: "three" } });
  });
  assert.deepEqual((await engine.list("Note", undefined, { bypass: true })).map((n) => n.text).sort(), ["one", "three"]);
});

test("a reference's label is given only to a caller who may read its target", async () => {
  const { engine } = engineFor([
    { name: "Secret", attributes: { id: { type: "uuid", generated: true }, name: { type: "string" } }, authorization: { get: { boss: "Yes" }, list: { boss: "Yes" }, create: {}, update: {} } },
    { name: "Task", attributes: { id: { type: "uuid", generated: true }, secret: { type: "reference", entity: "Secret" } }, authorization: { get: { boss: "Yes", clerk: "Yes" }, list: { boss: "Yes", clerk: "Yes" }, create: {}, update: {} } },
  ]);
  const secret = await engine.create("Secret", { name: "Project Falcon" });
  const task = await engine.create("Task", { secret: secret.id });
  assert.deepEqual(await engine.labels("Task", task, as("boss")), { secret: "Project Falcon" });
  assert.deepEqual(await engine.labels("Task", task, as("clerk")), {}, "a clerk may not read the Secret");
});

test("only the system or the user administrator links a record to a user who already exists", async () => {
  const users = new MemoryUserStore();
  const provisioner = new UserProvisioner(users);
  const person = {
    name: "Person", features: { "user-account": { email: "email", name: "name", roles: ["approver"] } },
    attributes: { id: { type: "uuid", generated: true }, name: { type: "string" }, email: { type: "string" } },
    authorization: { create: { coordinator: "Yes", admin: "Yes" }, update: { coordinator: "Yes" }, get: { coordinator: "Yes" }, list: { coordinator: "Yes" } },
  };
  const { engine } = engineFor([person], { users: provisioner, linksUsers: (p) => p.id === "System" || p.roles.includes("admin") });
  await engine.create("Person", { name: "Coordinator", email: "me@example.com" });   // the system: the seed
  // A coordinator who may create people cannot make themselves an approver by their own email…
  await assert.rejects(engine.create("Person", { name: "Me again", email: "me@example.com" }, as("coordinator")), (e) => e.status === 403 && /existing user/.test(e.message));
  // …but may give a new person a new user.
  await engine.create("Person", { name: "New", email: "new@example.com" }, as("coordinator"));
  assert.ok(await users.findByEmail("new@example.com"));
  // The administrator may link a record to an existing user.
  await engine.create("Person", { name: "Same person", email: "me@example.com" }, as("admin"));
  assert.equal((await users.findByEmail("me@example.com")).links.length, 2);
});

test("a declarative custom operation's changes are authorized as the caller's own", async () => {
  const { engine } = engineFor([
    { name: "Log", attributes: { id: { type: "uuid", generated: true }, note: { type: "string" } }, authorization: { create: { admin: "Yes" }, get: {}, list: {}, update: {} } },
    {
      name: "Ticket", attributes: { id: { type: "uuid", generated: true }, note: { type: "string" } },
      operations: { ...ops, close: { action: "custom", create: { entity: "Log", data: { note: "$note" } } } },
      authorization: { create: { clerk: "Yes" }, close: { clerk: "Yes" }, get: { clerk: "Yes" }, list: { clerk: "Yes" }, update: { clerk: "Yes" } },
    },
  ]);
  const ticket = await engine.create("Ticket", { note: "x" });
  await assert.rejects(engine.run("Ticket", "close", { id: ticket.id, note: "closed" }, as("clerk")), (e) => e.status === 403, "a clerk may not create a Log");
  assert.equal((await engine.list("Log", undefined, { bypass: true })).length, 0);
});

test("a list's filters through run, as through the API", async () => {
  const { engine } = engineFor([{ name: "Note", attributes: { id: { type: "uuid", generated: true }, text: { type: "string" } } }]);
  await engine.create("Note", { text: "a" });
  await engine.create("Note", { text: "b" });
  assert.deepEqual((await engine.run("Note", "list", { text: "b" })).map((n) => n.text), ["b"]);
});

test("a transaction that met a concurrent change is run again", async () => {
  const { engine } = engineFor([{ name: "Note", attributes: { id: { type: "uuid", generated: true }, text: { type: "string" } } }]);
  let attempts = 0;
  const result = await engine.transaction({ bypass: true }, async () => {
    attempts++;
    if (attempts < 3) throw Object.assign(new Error("serialization failure"), { retryable: true });
    return "done";
  });
  assert.equal(result, "done");
  assert.equal(attempts, 3);
  await assert.rejects(engine.transaction({ bypass: true }, async () => { throw Object.assign(new Error("always"), { retryable: true }); }), /always/, "not for ever");
});
