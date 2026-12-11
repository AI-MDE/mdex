// The runtime schemas (src/meta/RuntimeSchemas.ts, schemas/) and the /meta parts (src/http/MetaApi.ts), reusing what
// existed: the capability design schema for the data model and the use cases, the Method's authorization format for
// access control (mde specs/design/framework/runtime-schemas.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { RuntimeSchemas, RuntimeSchema } from "../src/meta/RuntimeSchemas.ts";
import { MetaApi } from "../src/http/MetaApi.ts";
import { UiDefinition } from "../src/meta/UiDefinition.ts";
import { PageCatalog } from "../src/meta/PageCatalog.ts";

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../schemas/${name}`, import.meta.url), "utf8"));

test("six parts, each with its runtime schema; the data model, use cases and workflow reuse the capability design schema; the API's is OpenAPI's", () => {
  assert.deepEqual(RuntimeSchemas.all().map((s) => [s.part, s.file]), [
    ["data-model", "capability-design.schema.json"], ["use-cases", "capability-design.schema.json"],
    ["access-control", "access-control.schema.json"], ["ui", "ui.schema.json"],
    ["workflow", "capability-design.schema.json"], ["api", null],
  ]);
  for (const s of RuntimeSchemas.all().filter((x) => x.file)) assert.ok(RuntimeSchemas.schema(s), `${s.file} is shipped`);
  assert.match(RuntimeSchemas.id(RuntimeSchema.Api), /^https:\/\/spec\.openapis\.org\/oas\/3\.1\//, "OpenAPI's own schema, named, not shipped");
});

test("the UI schema's measure and conditions are the capability design schema's, unchanged", () => {
  const design = read("capability-design.schema.json").$defs, ui = read("ui.schema.json").$defs;
  for (const k of ["name", "text", "condition", "conditions", "measure"]) assert.deepEqual(ui[k], design[k], k);
});

test("the access control schema takes the Method's authorization format as it is, and refuses another form", () => {
  const file = { $comment: "Generated.", roles: { dispatcher: { title: "Dispatcher", description: "Assigns." }, manager: { title: "Manager", reads: "all" } },
    ServiceRequest: { accept: ["dispatcher", "manager"], read: ["dispatcher", "manager"], cancel: [] } };
  assert.deepEqual(RuntimeSchemas.validate(RuntimeSchema.AccessControl, file), []);
  const problems = RuntimeSchemas.validate(RuntimeSchema.AccessControl, { roles: { Boss: {} }, order: { read: ["x"] } });
  assert.ok(problems.some((p) => /roles\.Boss: has no title/.test(p)));
  assert.ok(problems.some((p) => /\.order \(name\)/.test(p)), "an entity's name starts with a capital");
});

test("/meta lists every part with its schema; each part and its schema are served; an unknown one is not", () => {
  const entities = new Map([["Order", { attributes: { id: {} }, operations: {}, relationships: {} }]]);
  const ui = new UiDefinition({ $schema: "@omnibuilder/runtime/schemas/ui.schema.json" }, null);
  const meta = new MetaApi({ application: "shop", ui, catalog: () => PageCatalog.build(entities, ui.toJSON()), sources: {
    dataModel: () => ({ designs: [{ capability: "sales", design: { entities: { Order: {} } } }] }),
    useCases: () => ({ designs: [{ capability: "sales", useCases: {} }] }),
    accessControl: () => ({ roles: { clerk: { title: "Clerk" } } }),
    api: () => ({ openapi: "3.1.0" }),
    workflow: () => ({ engine: "OWF", processes: [] }),
  } });
  assert.deepEqual(meta.answer("/meta").parts.map((p) => [p.part, p.url, p.schemaUrl]), [
    ["data-model", "/meta/data-model", "/meta/data-model/schema"], ["use-cases", "/meta/use-cases", "/meta/use-cases/schema"],
    ["access-control", "/meta/access-control", "/meta/access-control/schema"], ["ui", "/meta/ui", "/meta/ui/schema"],
    ["workflow", "/meta/workflow", "/meta/workflow/schema"], ["api", "/meta/api", "/meta/api/schema"],
  ]);
  assert.equal(meta.answer("/meta/workflow").engine, "OWF");
  assert.equal(meta.answer("/meta/api").openapi, "3.1.0");
  assert.match(meta.answer("/meta/api/schema").$ref, /openapis\.org/);
  assert.equal(meta.answer("/meta/data-model").designs[0].capability, "sales");
  assert.equal(meta.answer("/meta/access-control").roles.clerk.title, "Clerk");
  assert.equal(meta.answer("/meta/access-control/schema").$id, "@omnibuilder/runtime/schemas/access-control.schema.json");
  assert.equal(meta.answer("/meta/use-cases/schema").title, read("capability-design.schema.json").title);
  assert.equal(meta.answer("/meta/ui/nothing"), undefined);
});
