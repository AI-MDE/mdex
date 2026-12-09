// The UI definition (src/meta/UiDefinition.ts, runtime schema schemas/ui.schema.json) and /meta (src/http/MetaApi.ts):
// an application describes its UI in specs/design/ui.json, valid against the runtime schema, checked against its data
// model and access control when it starts, and served at /meta/ui (mde specs/design/framework/runtime-schemas.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { UiDefinition, UI_SCHEMA_ID } from "../src/meta/UiDefinition.ts";
import { PageCatalog } from "../src/meta/PageCatalog.ts";
import { MetaApi } from "../src/http/MetaApi.ts";

const entities = new Map([
  ["Customer", { attributes: { id: { type: "uuid" }, name: { type: "string" } }, operations: { list: { action: "list" } }, relationships: {} }],
  ["Order", { attributes: { id: { type: "uuid" }, number: { type: "string" }, status: { type: "enum" }, customer: { type: "reference", entity: "Customer" } },
    operations: { list: { action: "list" } }, relationships: { orderLines: { entity: "OrderLine" } } }],
]);
const roles = ["clerk", "manager"];

function specsWith(ui) {
  const specs = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ui-def-")), "specs");
  fs.mkdirSync(path.join(specs, "design"), { recursive: true });
  if (ui !== undefined) fs.writeFileSync(path.join(specs, "design", "ui.json"), typeof ui === "string" ? ui : JSON.stringify(ui));
  return specs;
}
const problemsOf = (fn) => { try { fn(); return []; } catch (e) { return e.problems ?? [e.message]; } };

const valid = {
  $schema: UI_SCHEMA_ID, version: 1,
  style: { accent: "#2457c5", density: "compact" },
  navigation: { manager: { landing: "sales", menu: ["order", "customer"] } },
  profiles: { Order: { columns: ["number", "status"], hidden: ["customer"], children: ["orderLines"], tabs: false } },
  pages: {
    sales: { kind: "dashboard", title: "Sales", roles: ["manager"], measures: [{ title: "Open", entity: "Order", aggregate: "count", where: { status: "Open" } }] },
    "shipping-desk": { kind: "page", title: "Shipping desk", roles: ["manager"], serves: [{ entity: "Order", function: "ship" }], record: "order" },
  },
};

test("a valid ui.json loads as it is written", () => {
  const ui = UiDefinition.load(specsWith(valid), entities, roles);
  assert.deepEqual(ui.toJSON(), valid);
});

test("no ui.json: the conventions alone, and the dashboards a capability design kept, merged in; ui.json wins on an id", () => {
  const design = { sales: { kind: "dashboard", title: "Old sales", roles: ["manager"], measures: [{ title: "All", entity: "Order", aggregate: "count" }] }, list: { kind: "list" } };
  assert.deepEqual(Object.keys(UiDefinition.load(specsWith(), entities, roles, design).toJSON().pages), ["sales"]);
  assert.equal(UiDefinition.load(specsWith(valid), entities, roles, design).toJSON().pages.sales.title, "Sales");
});

test("the runtime schema refuses a ui.json of the wrong form, every problem listed", () => {
  const problems = problemsOf(() => UiDefinition.load(specsWith({ $schema: UI_SCHEMA_ID, style: { accent: "blue", theme: "dark" },
    pages: { Bad: { kind: "page", title: "X" }, sum: { kind: "dashboard", title: "S", measures: [{ title: "T", entity: "Order", aggregate: "sum" }] } } }), entities, roles));
  assert.ok(problems.some((p) => /accent: "blue" is not of the form/.test(p)));
  assert.ok(problems.some((p) => /style: has an unexpected theme/.test(p)));
  assert.ok(problems.some((p) => /pages\.Bad \(name\)/.test(p)), "a page id is lower case");
  assert.ok(problems.some((p) => /pages\.sum/.test(p)), "a sum needs its attribute");
  assert.ok(problemsOf(() => UiDefinition.load(specsWith("{ not json"), entities, roles)).length === 1);
});

test("what the schema cannot say: the data model's names, the access control's roles, its own pages", () => {
  const problems = problemsOf(() => UiDefinition.load(specsWith({ $schema: UI_SCHEMA_ID,
    navigation: { boss: { landing: "nowhere" } },
    profiles: { Order: { columns: ["shoeSize"], children: ["invoices"] }, Invoice: {} },
    pages: { d: { kind: "dashboard", title: "D", roles: ["ghost"], measures: [{ title: "T", entity: "Order", aggregate: "count", by: "colour" }] } } }), entities, roles))
    .map((p) => p.split(": ").slice(1).join(": "));
  assert.deepEqual(problems.sort(), [
    "navigation.boss: no page nowhere", "navigation.boss: no such role in the access control",
    "pages.d: Order has no colour", "pages.d: no role ghost in the access control",
    "profiles.Invoice: no such entity in the data model", "profiles.Order: Order has no children invoices", "profiles.Order: Order has no shoeSize",
  ].sort());
});

test("/meta: the index, the UI definition, its runtime schema, its page catalog; nothing else", () => {
  const ui = UiDefinition.load(specsWith(valid), entities, roles);
  const sources = { dataModel: () => ({ designs: [] }), useCases: () => ({ designs: [] }), accessControl: () => null, api: () => ({}), workflow: () => ({ processes: [] }) };
  const meta = new MetaApi({ application: "shop", ui, catalog: () => PageCatalog.build(entities, ui.toJSON()), sources });
  const index = meta.answer("/meta");
  assert.equal(index.application, "shop");
  assert.deepEqual(index.parts.find((p) => p.part === "ui").schema, UI_SCHEMA_ID);
  assert.deepEqual(meta.answer("/meta/ui"), valid);
  assert.equal(meta.answer("/meta/ui/schema").$id, UI_SCHEMA_ID);
  assert.ok(meta.answer("/meta/ui/catalog").pages.some((p) => p.id === "shipping-desk"));
  assert.equal(meta.answer("/meta/workflows"), undefined);
});
