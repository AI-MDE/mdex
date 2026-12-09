// The page catalog (src/meta/PageCatalog.ts): every page and what it does; a link names an entity and a function,
// and the catalog says which page performs it for the person's roles (mde specs/design/framework/pages-by-convention.md).
import test from "node:test";
import assert from "node:assert/strict";
import { PageCatalog } from "../src/meta/PageCatalog.ts";

const crud = { get: { action: "get" }, list: { action: "list" }, create: { action: "create" }, update: { action: "update" }, delete: { action: "delete" } };
const grants = (ops, roles) => Object.fromEntries(ops.map((o) => [o, Object.fromEntries(roles.map((r) => [r, "Yes"]))]));
const entities = new Map([
  ["Customer", { title: "Customer", plural: "Customers", attributes: { id: { type: "uuid" } }, operations: crud }],
  ["Order", { title: "Order", plural: "Orders", attributes: { id: { type: "uuid" }, customer: { type: "reference", entity: "Customer" } },
    operations: { ...crud, ship: { action: "transition" } }, authorization: { ...grants(["get", "list", "create", "update", "delete"], ["clerk", "manager"]), ship: { manager: "Yes" } } }],
  ["OrderLine", { title: "Order line", attributes: { id: { type: "uuid" }, order: { type: "reference", entity: "Order", kind: "composition" } },
    operations: crud, authorization: grants(["get", "list", "create", "update", "delete"], ["clerk"]) }],
  ["StatusType", { title: "Status type", attributes: { id: { type: "uuid" } }, operations: crud }],
]);
const ui = {
  profiles: { StatusType: { omit: true } },
  // The UI definition's pages: one of the application's own, and a dashboard.
  pages: {
    "shipping-desk": { kind: "page", title: "Shipping desk", roles: ["manager"], serves: [{ entity: "Order", function: "ship" }] },
    "sales-dashboard": { kind: "dashboard", title: "Sales", roles: ["manager"], measures: [{ entity: "Order" }] },
  },
};
const catalog = PageCatalog.build(entities, ui);

test("the catalog: declared pages, a profile per main entity (not its parts, not an omitted one), a dashboard per designed one", () => {
  assert.deepEqual(catalog.entries.map((e) => `${e.kind}:${e.id}`), ["page:shipping-desk", "profile:customer", "profile:order", "dashboard:sales-dashboard"]);
  const order = catalog.entries.find((e) => e.id === "order");
  assert.equal(order.record, "order");
  assert.ok(order.serves.some((s) => s.entity === "OrderLine" && s.function === "edit" && s.via === "Order"), "its parts' functions, through it");
  assert.deepEqual(order.roles, ["clerk", "manager"], "who may read its list");
});

test("a link resolves to the page that performs it for these roles, with the record it chooses", () => {
  assert.deepEqual(catalog.resolve({ entity: "Order", function: "view", record: "o1" }, ["clerk"]), { page: "order", query: { order: "o1" } });
  assert.deepEqual(catalog.resolve({ entity: "Customer", function: "view", record: "c1" }, ["clerk"]), { page: "customer", query: { customer: "c1" } }, "an entity no authorization names: open to every role");
  assert.deepEqual(catalog.resolve({ entity: "OrderLine", function: "edit", record: "l1" }, ["clerk"]), { page: "order", query: {} }, "a part: its parent's profile");
});

test("a declared page is preferred; a function the roles may not run has no page", () => {
  assert.deepEqual(catalog.resolve({ entity: "Order", function: "ship", record: "o1" }, ["manager"]), { page: "shipping-desk", query: {} });
  assert.equal(catalog.resolve({ entity: "Order", function: "ship" }, ["clerk"]), null);
  assert.equal(catalog.resolve({ entity: "Invoice", function: "view" }, ["clerk"]), null);
});

test("what a person may see, preferred first; the catalog as data", () => {
  assert.deepEqual(catalog.visible(["clerk"]).map((e) => e.id), ["customer", "order"]);
  assert.equal(catalog.toJSON().type, "page-catalog");
  assert.equal(new PageCatalog(JSON.parse(JSON.stringify(catalog.toJSON())).pages).resolve({ entity: "Order", function: "list" }, ["clerk"]).page, "order", "rebuilt from GET /ui's JSON");
});
