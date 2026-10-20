// Online help on the MDE runtime (src/http/RuntimeHelp.ts; docs/online-help.md): the user guide's
// section for the page, and what the loaded design says of it, by the engine's grants.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Application } from "../src/app/Application.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const req = "specs/requirements/capabilities/people";
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const design = {
  type: "capability-design", capability: "people", realizes: `${req}/overview.md`,
  entities: {
    Person: {
      realizes: `${req}/person/person.md`, title: "Person", plural: "People", description: "Someone who works here.",
      storage: { table: "people" },
      attributes: { id, name: { title: "Name", description: "As it is shown.", businessType: "string", column: "name", type: "text", nullable: false } },
      relationships: {}, label: ["name"], states: null,
      operations: {
        create: { inputs: ["name"], outputs: "record", enforces: [{ rule: "name-unique", where: "database", refusal: { status: 409, code: "duplicate" } }] },
        read: { inputs: [], outputs: "record" }, update: { inputs: ["name"], outputs: "record" }, delete: { inputs: [], outputs: "none" },
      },
    },
  },
  rules: { "name-unique": { realizes: `${req}/person/person.md`, title: "Name unique", text: "No two people share a name.", entity: "Person", kind: "unique", attributes: ["name"], message: "Someone already has this name." } },
  useCases: {},
  pages: {
    people: { realizes: "specs/design/page-set.md#people", title: "People", route: "/people", kind: "list", entity: "Person", roles: ["admin", "viewer"], fields: ["name"], actions: ["Person.create"], links: [] },
  },
};

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "help-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "people"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "people", "design.json"), JSON.stringify(design));
  fs.writeFileSync(path.join(root, "specs", "design", "authorization.json"), JSON.stringify({
    roles: { admin: { title: "Administrator" }, viewer: { title: "Viewer" } },
    Person: { create: ["admin"], read: ["admin", "viewer"], update: ["admin"], delete: ["admin"] },
  }));
  fs.mkdirSync(path.join(root, "app", "docs"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "docs", "user-guide.md"), "# Guide\n\n<a id=\"people\"></a>\n## People\n\nEveryone who works here. **New person** adds one.\n");
  fs.writeFileSync(path.join(root, ".env"), "AUTH_MODE=none\nMDE_LOG_LEVEL=error\n");
  return root;
}

test("runtime: /help/route answers the guide's section and the design's facts, by the engine's grants", async (t) => {
  const app = new Application({ project: project(), port: 0, env: {} });
  await app.start();
  t.after(() => app.stop());
  const base = `http://127.0.0.1:${app.port}`;
  const help = async (role, route = "/people") => {
    const res = await fetch(`${base}/help/route?path=${encodeURIComponent(route)}`, { headers: { "x-role": role } });
    return { status: res.status, body: await res.json() };
  };
  const admin = await help("admin");
  assert.equal(admin.status, 200);
  assert.equal(admin.body.page, "people");
  assert.match(admin.body.guide.html, /<strong>New person<\/strong>/);
  assert.deepEqual(admin.body.actions.map((a) => a.action), ["Person.create"]);
  assert.deepEqual(admin.body.fields, [{ name: "name", title: "Name", required: true, description: "As it is shown." }]);
  assert.equal(admin.body.rules[0].message, "Someone already has this name.");
  const viewer = await help("viewer");
  assert.equal(viewer.status, 200);
  assert.deepEqual(viewer.body.actions, [], "a viewer may not create a person");
  assert.equal((await help("stranger")).status, 404, "a page the caller may not open has no help");
  assert.equal((await help("admin", "/nowhere")).status, 404);
});
