// Work items (src/work/; method/optional-features/collaboration/work-items.md; docs/case-work.md):
// the runtime's Entity Classes for the concepts work-items and comments contribute, on the compiled
// fixture design (fixtures/work-items/design.json), as an application has it. One test per promise.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadApplication } from "../src/meta/index.ts";
import { JsonStore } from "../src/store/JsonStore.ts";
import { Engine } from "../src/engine/Engine.ts";
import { SYSTEM } from "../src/engine/Caller.ts";
import { BusinessEvents } from "../src/events/BusinessEvents.ts";
import { MyWork } from "../src/work/MyWork.ts";
import { TargetKind } from "../src/work/TargetKind.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const DESIGN = fileURLToPath(new URL("./fixtures/work-items/design.json", import.meta.url));

async function setup({ authorizer, events = false, appClasses } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "work-items-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  const dir = path.join(root, "specs", "design", "capabilities", "people");
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(DESIGN, path.join(dir, "design.json"));
  const model = await loadApplication(path.join(root, "specs"), { entityClasses: appClasses });
  const store = new JsonStore({ entities: model.entities }, null);
  const be = events ? new BusinessEvents({ events: model.events, subscriptions: {}, entities: model.entities, useCases: model.useCases, store, source: "test", dispatch: { sender: "s1", settleMs: 0 } }) : undefined;
  const engine = new Engine({ entities: model.entities, useCases: model.useCases, store, authorizer, events: be });
  for (const code of ["Feedback", "Complaint", "Task", "Investigation"]) await engine.create("WorkItemType", { code, title: code }, SYSTEM);
  for (const code of ["Responsible", "Candidate", "Approver"]) await engine.create("AssignmentType", { code, title: code }, SYSTEM);
  await engine.create("Employee", { id: "e1", fullName: "Ana Lima" }, SYSTEM);
  const item = (data, caller = SYSTEM) => engine.create("WorkItem", data, caller);
  const op = (entity, operation, args, caller = SYSTEM) => engine.run(entity, operation, args, caller);
  return { engine, store, be, item, op };
}
const employee = (id = "e1") => ({ kind: TargetKind.Record, entity: "Employee", id });

test("work-items/tree-any-depth: children and grandchildren, the tree at any depth", async () => {
  const { item, op } = await setup();
  await item({ id: "w1", type: "Investigation", title: "Quality issue" });
  await item({ id: "w2", type: "Task", title: "Collect samples", parent: "w1" });
  await item({ id: "w3", type: "Task", title: "Ship to lab", parent: "w2" });
  const tree = await op("WorkItem", "tree", { id: "w1" });
  assert.equal(tree.children[0].id, "w2");
  assert.equal(tree.children[0].children[0].id, "w3");
});

test("work-items: a work item's title is not blank, on create and on update", async () => {
  const { item, engine } = await setup();
  await assert.rejects(item({ id: "w1", type: "Task", title: "   " }), /title is required/);
  await item({ id: "w2", type: "Task", title: "Real" });
  await assert.rejects(engine.update("WorkItem", "w2", { title: "" }, SYSTEM), /title is required/);
});

test("work-items/reclassify-keeps-identity: same id, original type and text; an update cannot change type or parent", async () => {
  const { item, op, engine } = await setup();
  const w = await item({ id: "w1", type: "Feedback", title: "The app is slow", description: "Pages take 10s" });
  assert.equal(w.status, "open");
  assert.equal(w.originalType, "Feedback");
  const after = await op("WorkItem", "reclassify", { id: "w1", type: "Complaint" });
  assert.equal(after.id, "w1");
  assert.equal(after.type, "Complaint");
  assert.equal(after.originalType, "Feedback");
  assert.equal(after.originalText, "Pages take 10s");
  await assert.rejects(engine.update("WorkItem", "w1", { type: "Task" }, SYSTEM), /changed only by/);
  await engine.run("WorkItemType", "deactivate", { id: "Task" }, SYSTEM);
  await assert.rejects(op("WorkItem", "reclassify", { id: "w1", type: "Task" }), /no longer in use/);
  assert.ok((await op("WorkItem", "history", { id: "w1" })).length >= 2, "history is kept whatever the audit settings");
});

test("work-items/move-no-cycle: never under itself or a descendant, within the depth", async () => {
  const { item, op } = await setup();
  await item({ id: "a", type: "Task", title: "A" });
  await item({ id: "b", type: "Task", title: "B", parent: "a" });
  await item({ id: "c", type: "Task", title: "C", parent: "b" });
  await assert.rejects(op("WorkItem", "move", { id: "a", parent: "c" }), /itself or one of its own descendants/);
  await assert.rejects(op("WorkItem", "move", { id: "a", parent: "a" }), /itself/);
  // maxDepth 4: a (1) > b (2) > c (3); moving a 2-high subtree under c makes 5.
  await item({ id: "x", type: "Task", title: "X" });
  await item({ id: "y", type: "Task", title: "Y", parent: "x" });
  await assert.rejects(op("WorkItem", "move", { id: "x", parent: "c" }), /4 deep at most/);
  const moved = await op("WorkItem", "move", { id: "x", parent: "b" });
  assert.equal(moved.parent, "b");
  const top = await op("WorkItem", "move", { id: "x", parent: null });
  assert.equal(top.parent, null);
});

test("work-items/assignments-typed: several of different types; none implied on children; an ended one kept", async () => {
  const { item, op, engine } = await setup();
  await item({ id: "p", type: "Investigation", title: "Parent" });
  await item({ id: "k", type: "Task", title: "Child", parent: "p" });
  const r = await op("Assignment", "assign", { workItem: "k", type: "Responsible", assignee: employee() });
  await op("Assignment", "assign", { workItem: "k", type: "Approver", assignee: { kind: "role", id: "manager" } });
  await op("Assignment", "assign", { workItem: "p", type: "Responsible", assignee: { kind: "user", id: "u9" } });
  const onChild = await engine.list("Assignment", { workItem: "k" }, SYSTEM);
  assert.deepEqual(onChild.map((a) => a.type).sort(), ["Approver", "Responsible"]);
  assert.equal(r.assignedBy, SYSTEM.principal.id);
  const ended = await op("Assignment", "unassign", { id: r.id });
  assert.equal(ended.active, false);
  assert.ok(ended.endedAt);
  assert.equal((await engine.list("Assignment", { workItem: "k" }, SYSTEM)).length, 2, "an ended assignment is kept");
  await assert.rejects(engine.update("Assignment", r.id, { type: "Approver" }, SYSTEM));
  await assert.rejects(op("Assignment", "assign", { workItem: "k", type: "Watcher", assignee: employee() }), /not in the list/);
  await assert.rejects(op("Assignment", "assign", { workItem: "k", type: "Responsible", assignee: { kind: "agent", id: "stranger" } }), /not an agent/);
});

test("work-items/target-valid: links checked; a record an open work item links is not deleted", async () => {
  const { item, op, engine } = await setup();
  await item({ id: "w1", type: "Complaint", title: "About Ana" });
  await op("WorkItem", "link", { id: "w1", target: employee() });
  await assert.rejects(op("WorkItem", "link", { id: "w1", target: employee() }), /already links/);
  await assert.rejects(op("WorkItem", "link", { id: "w1", target: employee("nobody") }), /not found/);
  await assert.rejects(op("WorkItem", "link", { id: "w1", target: { kind: "record", entity: "WorkItemType", id: "Task" } }), /not something this may be about/);
  await assert.rejects(op("WorkItem", "link", { id: "w1", target: { kind: "design", meta: "entity", id: "Nope" } }), /the design has no entity Nope/);
  const design = await op("WorkItem", "link", { id: "w1", target: { kind: "design", meta: "entity", id: "Employee" } });
  assert.equal(design.target.title, "Employee", "a design element's title is kept on the link");
  await assert.rejects(engine.remove("Employee", "e1", SYSTEM), /open work item w1/);
  await op("WorkItem", "cancel", { id: "w1" });
  await engine.remove("Employee", "e1", SYSTEM);
  await assert.rejects(engine.remove("WorkItem", "w1", SYSTEM), /cancel it/);
});

test("work-items/promote-comment and comments: about a target, immutable, deleted with its record, promoted", async () => {
  const { op, engine } = await setup();
  const c = await op("Comment", "add", { about: employee(), text: "Asked for a new laptop" });
  assert.equal(c.createdBy, SYSTEM.principal.id);
  await assert.rejects(op("Comment", "add", { about: employee(), text: "   " }), /required/);
  await assert.rejects(engine.update("Comment", c.id, { text: "changed" }, SYSTEM), /not changed/);
  const about = await engine.list("Comment", { about: "Employee:e1" }, SYSTEM);
  assert.deepEqual(about.map((x) => x.id), [c.id]);
  const w = await op("Comment", "promote", { id: c.id, type: "Task" });
  assert.equal(w.origin, "comment");
  assert.equal(w.originRef, c.id);
  assert.equal((await engine.list("Link", { workItem: w.id }, SYSTEM))[0].target.id, "e1");
  assert.equal((await engine.get("Comment", c.id, SYSTEM)).text, "Asked for a new laptop", "the comment is unchanged");
  await op("WorkItem", "complete", { id: w.id });
  await engine.remove("Employee", "e1", SYSTEM);
  assert.equal((await engine.list("Comment", undefined, SYSTEM)).length, 0, "its comments went with it");
});

test("work-items/no-wider-access: a child is read by its own grants, not its parent's", async () => {
  const authorizer = {
    authorize: (_p, e, operation, record) => ({ allowed: !(e.name === "WorkItem" && operation === "get" && record?.title === "Secret"), reason: "secret" }),
    restrict: () => null,
  };
  const { item, op } = await setup({ authorizer });
  await item({ id: "p", type: "Investigation", title: "Open" });
  await item({ id: "s", type: "Task", title: "Secret", parent: "p" });
  await item({ id: "t", type: "Task", title: "Visible", parent: "p" });
  const caller = { principal: { id: "u1", name: "U", roles: ["coordinator"] } };
  const tree = await op("WorkItem", "tree", { id: "p" }, caller);
  assert.deepEqual(tree.children.map((c) => c.id), ["t"]);
});

test("work-items/process-held: a process work item is not moved or reclassified while it runs", async () => {
  const { item, op, store } = await setup();
  const w = await item({ id: "pw", type: "Investigation", title: "Run" });
  await store.put("WorkItem", "pw", { ...w, process: "purchase:1" });
  await item({ id: "other", type: "Task", title: "Other" });
  await assert.rejects(op("WorkItem", "reclassify", { id: "pw", type: "Task" }), /while it runs/);
  await assert.rejects(op("WorkItem", "move", { id: "pw", parent: "other" }), /while it runs/);
});

test("work-items/my-work: active assignments to my user, my roles, and the records that are me", async () => {
  const { item, op, engine } = await setup();
  await item({ id: "r", type: "Investigation", title: "Root" });
  await item({ id: "a", type: "Task", title: "By role", parent: "r" });
  await item({ id: "b", type: "Task", title: "By record" });
  await item({ id: "c", type: "Task", title: "Someone else's" });
  await op("Assignment", "assign", { workItem: "a", type: "Candidate", assignee: { kind: "role", id: "Coordinator" } });
  await op("Assignment", "assign", { workItem: "b", type: "Responsible", assignee: employee() });
  await op("Assignment", "assign", { workItem: "c", type: "Responsible", assignee: { kind: "user", id: "u2" } });
  const me = { principal: { id: "u1", name: "Ana", roles: ["coordinator"], records: [{ entity: "Employee", id: "e1" }] } };
  const work = await new MyWork(engine).of(me);
  assert.deepEqual(work.map((w) => w.workItem.id).sort(), ["a", "b"]);
  assert.equal(work.find((w) => w.workItem.id === "a").root.id, "r");
  assert.deepEqual((await new MyWork(engine).of(me, { assignmentType: "Responsible" })).map((w) => w.workItem.id), ["b"]);
});

test("work-items: its business events are recorded as the design declares them", async () => {
  const { item, op, be } = await setup({ events: true });
  await item({ id: "w1", type: "Feedback", title: "Hello" });
  await op("WorkItem", "reclassify", { id: "w1", type: "Complaint" });
  await op("Assignment", "assign", { workItem: "w1", type: "Responsible", assignee: employee() });
  await op("WorkItem", "complete", { id: "w1" });
  await op("Comment", "add", { about: { kind: "record", entity: "WorkItem", id: "w1" }, text: "Done" });
  const types = (await be.outbox.occurrences()).map((o) => o.type).reverse();
  assert.deepEqual(types, ["work-item-created", "work-item-reclassified", "work-item-assigned", "work-item-completed", "comment-added"]);
});

test("work-items: the application's class for a contributed entity extends the runtime's", async () => {
  await assert.rejects(setup({ appClasses: { WorkItem: class WorkItem { create() {} } } }), /extends the runtime's WorkItemClass/);
});

test("work-items: a process's user task is completed by whom it is assigned to; the system is not held to it", async () => {
  const allowAll = { authorize: () => ({ allowed: true }) };
  const { item, op, store, engine } = await setup({ authorizer: allowAll });
  const w = await item({ id: "pt", type: "Task", title: "Approve" });
  await store.put("WorkItem", "pt", { ...w, process: "purchase@1", element: "Approve" });
  await op("Assignment", "assign", { workItem: "pt", type: "Candidate", assignee: { kind: "role", id: "manager" } });
  const as = (id, roles) => ({ principal: { id, name: id, roles } });
  await assert.rejects(op("WorkItem", "complete", { id: "pt" }, as("u1", ["clerk"])), /completed by whom it is assigned to/);
  const done = await op("WorkItem", "complete", { id: "pt" }, as("u2", ["manager"]));
  assert.equal(done.status, "completed");
  const adhoc = await item({ id: "ah", type: "Task", title: "Ad hoc" });
  assert.equal((await op("WorkItem", "complete", { id: adhoc.id }, as("u1", ["clerk"]))).status, "completed", "a work item no process runs is not held to it");
  const other = await item({ id: "p2", type: "Task", title: "Approve again" });
  await store.put("WorkItem", "p2", { ...other, process: "purchase@1", element: "Approve" });
  assert.equal((await engine.run("WorkItem", "complete", { id: "p2" }, SYSTEM)).status, "completed");
});
