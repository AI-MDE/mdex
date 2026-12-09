// Composition (mde specs/architecture/framework-first.md, step 6): a design relationship's `kind`.
// A composition child belongs to its parent: the parent's relationship to it says so, and deleting the
// parent deletes it first, in the same transaction, by the child's own delete. Any other reference
// still stops a delete while it refers.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadModel } from "../src/meta/index.ts";
import { JsonStore } from "../src/store/JsonStore.ts";
import { createEngine } from "../src/engine/Engine.ts";

const req = "specs/requirements/capabilities/sales";
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const entity = (name, table, attributes, relationships, operations) => ({
  realizes: `${req}/${table}.md`, title: name, description: `A ${name}.`, storage: { table },
  attributes: { id, ...attributes }, relationships, label: [Object.keys(attributes)[0]], states: null, operations,
});
const crud = { create: { inputs: [], outputs: "record" }, read: { inputs: [], outputs: "record" }, delete: { inputs: [], outputs: "none" } };

const design = ({ lineDelete = true } = {}) => ({
  type: "capability-design", capability: "sales", realizes: `${req}/overview.md`,
  entities: {
    Order: entity("Order", "orders", { number: { title: "Number", businessType: "string", column: "number", type: "text", nullable: false } }, {}, crud),
    OrderLine: entity("OrderLine", "order_lines", { item: { title: "Item", businessType: "string", column: "item", type: "text", nullable: false } },
      { order: { title: "Order", column: "order_id", references: "Order", nullable: false, onDelete: "cascade", kind: "composition" } },
      lineDelete ? crud : { create: crud.create, read: crud.read }),
    Shipment: entity("Shipment", "shipments", { carrier: { title: "Carrier", businessType: "string", column: "carrier", type: "text", nullable: false } },
      { order: { title: "Order", column: "order_id", references: "Order", nullable: false, onDelete: "restrict", kind: "association" } }, crud),
  },
  rules: {}, useCases: {}, pages: {},
});

// An application with its design alone: the runtime validates it against the schema it ships.
function engineFor(json) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "composition-"));
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "sales"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "sales", "design.json"), JSON.stringify(json));
  const { entities } = loadModel(path.join(root, "specs"));
  return { entities, engine: createEngine({ entities, store: new JsonStore({ entities }) }) };
}

test("the design's kind reaches the model: the child's reference, and its parent's relationship to it", () => {
  const { entities } = engineFor(design());
  assert.equal(entities.get("OrderLine").attributes.order.kind, "composition");
  assert.equal(entities.get("Order").relationships.orderLines.kind, "composition");
  assert.equal(entities.get("Order").relationships.shipments.kind, "association");
});

test("deleting a parent deletes its composition children first, in the same transaction", async () => {
  const { engine } = engineFor(design());
  const order = await engine.run("Order", "create", { data: { number: "A-1" } });
  await engine.run("OrderLine", "create", { data: { order: order.id, item: "Pen" } });
  await engine.run("OrderLine", "create", { data: { order: order.id, item: "Ink" } });
  await engine.run("Order", "delete", { id: order.id });
  assert.deepEqual(await engine.readWhere("OrderLine", { order: order.id }), []);
});

test("an association still stops the delete, and then nothing is deleted, the children included", async () => {
  const { engine } = engineFor(design());
  const order = await engine.run("Order", "create", { data: { number: "A-2" } });
  await engine.run("OrderLine", "create", { data: { order: order.id, item: "Pen" } });
  await engine.run("Shipment", "create", { data: { order: order.id, carrier: "Post" } });
  await assert.rejects(engine.run("Order", "delete", { id: order.id }), /still referenced by 1 Shipment/);
  assert.equal((await engine.readWhere("OrderLine", { order: order.id })).length, 1, "the transaction undid the lines' delete");
});

test("a composition child with no delete operation stops its parent's delete, saying so", async () => {
  const { engine } = engineFor(design({ lineDelete: false }));
  const order = await engine.run("Order", "create", { data: { number: "A-3" } });
  await engine.run("OrderLine", "create", { data: { order: order.id, item: "Pen" } });
  await assert.rejects(engine.run("Order", "delete", { id: order.id }), /OrderLine has no delete operation/);
});
