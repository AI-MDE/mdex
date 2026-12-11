// The UI definition (src/meta/UiDefinition.ts, its files src/meta/UiFiles.ts, runtime schema schemas/ui.schema.json) and
// /meta (src/http/MetaApi.ts): an application describes its UI in specs/design/ui.json (style, navigation) and one file
// per page in specs/design/pages/, each valid against the runtime schema, checked against its data model and access
// control when it starts, and served together at /meta/ui (mde specs/design/framework/runtime-schemas.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { UiDefinition, UI_SCHEMA_ID } from "../src/meta/UiDefinition.ts";
import { UiFiles } from "../src/meta/UiFiles.ts";
import { PageCatalog } from "../src/meta/PageCatalog.ts";
import { MetaApi } from "../src/http/MetaApi.ts";

const entities = new Map([
  ["Customer", { attributes: { id: { type: "uuid" }, name: { type: "string" } }, operations: { list: { action: "list" } }, relationships: {} }],
  ["Order", { attributes: { id: { type: "uuid" }, number: { type: "string" }, status: { type: "enum" }, customer: { type: "reference", entity: "Customer" } },
    operations: { list: { action: "list" } }, relationships: { orderLines: { entity: "OrderLine" } } }],
]);
const roles = ["clerk", "manager"];

// A project whose UI says `ui`, written as its files: ui.json (style, navigation) and a file per page (UiFiles.split);
// a string is written as ui.json as it is.
function specsWith(ui) {
  const specs = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ui-def-")), "specs");
  fs.mkdirSync(path.join(specs, "design"), { recursive: true });
  if (typeof ui === "string") fs.writeFileSync(path.join(specs, "design", "ui.json"), ui);
  else if (ui !== undefined) {
    const files = new UiFiles(specs), split = UiFiles.split(ui, UiDefinition.profileId);
    fs.writeFileSync(files.uiFile, JSON.stringify(split.ui));
    for (const [id, page] of split.pages) { fs.mkdirSync(files.pagesDir, { recursive: true }); fs.writeFileSync(files.pageFile(id), JSON.stringify(page)); }
  }
  return specs;
}
const pageFile = (specs, id) => JSON.parse(fs.readFileSync(path.join(specs, "design", "pages", `${id}.json`), "utf8"));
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

test("a valid ui.json and its pages' files load as they are written, composed into one definition", () => {
  const ui = UiDefinition.load(specsWith(valid), entities, roles);
  assert.deepEqual(ui.toJSON(), valid);
});

test("a page's icon is optional and written in ui.json: a dashboard's, a page's, a profile's; none too long", () => {
  const withIcons = { ...valid, profiles: { Order: { ...valid.profiles.Order, icon: "▤" } },
    pages: { sales: { ...valid.pages.sales, icon: "📈" }, "shipping-desk": { ...valid.pages["shipping-desk"], icon: "⛟" } } };
  assert.deepEqual(UiDefinition.load(specsWith(withIcons), entities, roles).toJSON(), withIcons);
  assert.ok(problemsOf(() => UiDefinition.load(specsWith({ ...valid, pages: { sales: { ...valid.pages.sales, icon: "a very long icon" } } }), entities, roles)).length);
  assert.ok(problemsOf(() => UiDefinition.load(specsWith({ ...valid, profiles: { Order: { icon: "" } } }), entities, roles)).length);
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
  assert.ok(problems.some((p) => /Bad\.json: a page's file is named by its id/.test(p)), "a page id is lower case");
  assert.ok(problems.some((p) => /sum\.json: \.page/.test(p)), "a sum needs its attribute");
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

// The designer (pages-by-convention.md): anyone signed in may design a page; its layout is saved for everyone in ui.json.
const layout = { id: "root", group: { orientation: "vertical", sizes: ["auto", "auto"], cells: [{ id: "a", panel: "order-detail" }, { id: "b", panel: "order-list" }] } };

test("a page's layout saved by its designer: written to its own file, served, and loaded again at the next start", () => {
  const specs = specsWith(valid);
  const ui = UiDefinition.load(specs, entities, roles);
  assert.deepEqual(ui.saveLayout("shipping-desk", { layout, panels: { "order-list": { title: "Orders" } } }, specs, entities, roles), []);
  const written = pageFile(specs, "shipping-desk");
  assert.deepEqual(written.layout, layout);
  assert.equal(written.page.title, "Shipping desk", "the rest of the page's file is kept as written");
  assert.equal(pageFile(specs, "sales").page.title, "Sales", "the other pages' files are not touched");
  assert.deepEqual(ui.toJSON().layouts["shipping-desk"].layout, layout);
  assert.deepEqual(UiDefinition.load(specs, entities, roles).toJSON().layouts["shipping-desk"].layout, layout);
  assert.deepEqual(ui.saveLayout("shipping-desk", null, specs, entities, roles), []);
  assert.equal(ui.toJSON().layouts, undefined, "the last layout removed: no layouts left");
  assert.equal(pageFile(specs, "shipping-desk").layout, undefined);
});

test("a page's layout for a profile with no overrides gets a file of its own, and the file goes when the layout does", () => {
  const specs = specsWith(valid);
  const ui = UiDefinition.load(specs, entities, roles);
  assert.deepEqual(ui.saveLayout("customer", { layout }, specs, entities, roles), []);
  assert.deepEqual(pageFile(specs, "customer").layout, layout);
  assert.deepEqual(ui.saveLayout("customer", null, specs, entities, roles), []);
  assert.equal(fs.existsSync(path.join(specs, "design", "pages", "customer.json")), false, "nothing left to say: no file");
});

test("a profile's file is named after its entity; a change to any page's file is read again without a restart", () => {
  const specs = specsWith(valid);
  fs.writeFileSync(path.join(specs, "design", "pages", "orders.json"), JSON.stringify({ $schema: UI_SCHEMA_ID, entity: "Order" }));
  assert.ok(problemsOf(() => UiDefinition.load(specs, entities, roles)).some((p) => /the profile page of Order is pages\/order\.json/.test(p)));
  fs.rmSync(path.join(specs, "design", "pages", "orders.json"));
  const ui = UiDefinition.load(specs, entities, roles);
  const sales = pageFile(specs, "sales");
  sales.page.title = "Sales, this week";
  fs.writeFileSync(path.join(specs, "design", "pages", "sales.json"), JSON.stringify(sales));
  fs.utimesSync(path.join(specs, "design", "pages", "sales.json"), new Date(), new Date(Date.now() + 5000));
  assert.deepEqual(ui.refresh(), []);
  assert.equal(ui.toJSON().pages.sales.title, "Sales, this week");
});

test("a layout is saved even with no ui.json yet; one for no page, or of the wrong form, is not", () => {
  const specs = specsWith();
  const ui = UiDefinition.load(specs, entities, roles);
  assert.deepEqual(ui.saveLayout("sales-desk", { layout }, specs, entities, roles), ["layouts.sales-desk: no page sales-desk"]);
  assert.equal(fs.existsSync(path.join(specs, "design", "pages", "sales-desk.json")), false, "nothing written when refused");
  const withPage = specsWith(valid);
  assert.ok(UiDefinition.load(withPage, entities, roles).saveLayout("sales", { layout: { group: {} } }, withPage, entities, roles).length > 0, "a layout needs its id");
});

test("/meta/ui/layouts/<page>: PUT saves, DELETE removes, a bad one is 400 with its problems; no designer, nothing", () => {
  const specs = specsWith(valid);
  const ui = UiDefinition.load(specs, entities, roles);
  const sources = { dataModel: () => ({}), useCases: () => ({}), accessControl: () => null, api: () => ({}), workflow: () => ({}) };
  const meta = new MetaApi({ application: "shop", ui, catalog: () => PageCatalog.build(entities, ui.toJSON()), sources,
    designer: { save: (id, entry) => ui.saveLayout(id, entry, specs, entities, roles) } });
  assert.equal(meta.answer("/meta").design, true);
  const saved = meta.change("/meta/ui/layouts/sales", "PUT", { layout });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body, { page: "sales", layout: { layout } });
  assert.deepEqual(meta.answer("/meta/ui").layouts.sales, { layout });
  assert.equal(meta.change("/meta/ui/layouts/sales", "PUT", {}).status, 400);
  assert.deepEqual(meta.change("/meta/ui/layouts/nowhere", "PUT", { layout }).body.problems, ["layouts.nowhere: no page nowhere"]);
  assert.deepEqual(meta.change("/meta/ui/layouts/sales", "DELETE").body, { page: "sales", layout: null });
  assert.equal(meta.change("/meta/ui/sales", "PUT", { layout }), undefined);
  const reader = new MetaApi({ application: "shop", ui, catalog: () => PageCatalog.build(entities, ui.toJSON()), sources });
  assert.equal(reader.answer("/meta").design, false);
  assert.equal(reader.change("/meta/ui/layouts/sales", "PUT", { layout }), undefined);
});
