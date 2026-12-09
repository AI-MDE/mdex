// The application's API as OpenAPI 3.1 (src/meta/OpenApiDocument.ts), generated from the model: every route the runtime
// serves for it (routes.ts), each operation with its rules and roles (mde specs/design/framework/runtime-schemas.md).
import test from "node:test";
import assert from "node:assert/strict";
import { OpenApiDocument } from "../src/meta/OpenApiDocument.ts";

const entities = new Map([
  ["Order", {
    title: "Order", key: "id", stateAttribute: "status",
    attributes: {
      id: { type: "uuid", generated: true, required: true }, number: { type: "string", label: "Number", required: true },
      status: { type: "enum", values: ["Open", "Shipped"], required: true }, priority: { type: "enum", values: ["Low", "High"], required: true, default: "Low" },
      placed: { type: "date" }, customer: { type: "reference", entity: "Customer", required: true },
      version: { type: "number", generated: true, source: { type: "feature", name: "optimistic-concurrency" } },
    },
    operations: {
      get: { action: "get" }, list: { action: "list" }, create: { action: "create", title: "Place order", refusals: { "order-number-set": { status: 422 } } },
      update: { action: "update" }, delete: { action: "delete" }, ship: { action: "transition", title: "Ship" }, reprice: { action: "method", inputs: ["placed"] },
    },
    authorization: { get: { clerk: "Yes" }, list: { clerk: "Yes" }, create: { clerk: "Yes" }, update: { clerk: "Yes" }, delete: {}, ship: { manager: "Yes" }, reprice: {} },
  }],
]);
const doc = OpenApiDocument.build(entities, { title: "shop", version: "1.2.0" }).toJSON();
const op = (path, verb) => doc.paths[path]?.[verb];

test("OpenAPI 3.1: the application's name and version, and its sessions", () => {
  assert.equal(doc.openapi, "3.1.0");
  assert.deepEqual(doc.info.title, "shop");
  assert.equal(doc.info.version, "1.2.0");
  assert.ok(doc.components.securitySchemes.session && doc.components.securitySchemes.bearer);
});

test("every route the runtime serves for the entity, by its operation", () => {
  assert.equal(op("/api/Order", "get").operationId, "Order.list");
  assert.equal(op("/api/Order/{id}", "get").operationId, "Order.get");
  assert.equal(op("/api/Order", "post").operationId, "Order.create");
  assert.equal(op("/api/Order/{id}", "patch").operationId, "Order.update");
  assert.ok(op("/api/Order/{id}", "delete").responses[204]);
  assert.equal(op("/api/Order/ship", "post").operationId, "Order.ship");
  assert.deepEqual(op("/api/Order/reprice", "post").requestBody.content["application/json"].schema.required, ["id"], "the record's id, then its inputs");
  assert.ok(op("/api/Order/reprice", "post").requestBody.content["application/json"].schema.properties.placed);
});

test("each operation says the rules it can refuse with and the roles that may run it; every 4xx is the runtime's refusal", () => {
  const create = op("/api/Order", "post");
  assert.deepEqual(create["x-mde-rules"], ["order-number-set"]);
  assert.ok(create.responses[422], "a business rule's refusal");
  assert.deepEqual(op("/api/Order/ship", "post")["x-mde-roles"], ["manager"]);
  assert.deepEqual(op("/api/Order/{id}", "delete")["x-mde-roles"], [], "no role may delete");
  assert.equal(create.responses[403].content["application/json"].schema.$ref, "#/components/schemas/Refusal");
});

test("a record and an input: what the runtime sets is read-only and not sent; what it fills is not required", () => {
  const record = doc.components.schemas.Order.properties, input = doc.components.schemas.OrderInput;
  assert.equal(record.id.readOnly, true);
  assert.equal(record.version.readOnly, true);
  assert.deepEqual(record.status.enum, ["Open", "Shipped"]);
  assert.equal(record.placed.format, "date");
  assert.ok(!("id" in input.properties) && !("version" in input.properties));
  assert.deepEqual(input.required, ["number", "customer"], "not the state (it starts at its initial value), not a defaulted priority");
});

test("every $ref resolves", () => {
  const refs = [...JSON.stringify(doc).matchAll(/"\$ref":"#\/components\/schemas\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length > 0);
  for (const r of refs) assert.ok(doc.components.schemas[r], r);
});
