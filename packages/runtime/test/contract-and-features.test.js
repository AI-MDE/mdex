// Two defects the hr-runtime trial found (mde specs/architecture/framework-first.md, step 2):
//   - a design that names a Feature's own attribute (`version`, beside optimistic-concurrency) did not load;
//   - an application started on its own (no Method copy, no Method folder given) found no design schema,
//     and the Method's schema had moved (metamodel/design/model/, Method 0.6.0).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyFeatureContributions } from "../src/meta/features.ts";
import { loadModel } from "../src/meta/index.ts";

const concurrency = {
  enabledFor: () => [{ config: {}, feature: { name: "optimistic-concurrency", contributions: () => ({ attributes: { version: { type: "number", generated: true, source: { type: "feature", name: "optimistic-concurrency" } } } }) } }],
};

test("a designed attribute of the Feature's name and type is the Feature's, keeping the design's label and column", () => {
  const entity = { name: "AssignmentRequest", attributes: { version: { type: "number", label: "Version", column: "row_version", required: true } } };
  const version = applyFeatureContributions(entity, concurrency).attributes.version;
  assert.equal(version.source.name, "optimistic-concurrency");
  assert.equal(version.generated, true);
  assert.equal(version.column, "row_version");
  assert.equal(version.required, undefined, "the Feature sets it; the caller does not send it");
});

test("a designed attribute of the Feature's name but another type is refused, saying what to do", () => {
  assert.throws(() => applyFeatureContributions({ name: "Doc", attributes: { version: { type: "string" } } }, concurrency), /the design has version as a string, not the Feature's number. Rename/);
});

test("with no Method copy and no Method folder, the runtime validates the design against the schema it ships", () => {
  const shipped = fileURLToPath(new URL("../schemas/capability-design.schema.json", import.meta.url));
  assert.ok(fs.existsSync(shipped), "the runtime ships the design schema (schemas/)");
  // An application folder with a design and nothing else: no method/ beside its specs.
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "rt-contract-"));
  const design = { type: "capability-design", capability: "notes", realizes: "specs/requirements/capabilities/notes/overview.md",
    entities: { Note: { realizes: "specs/requirements/capabilities/notes/note.md", title: "Note", description: "A note.", storage: { table: "notes" },
      attributes: { id: { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" }, text: { title: "Text", businessType: "text", column: "text", type: "text", nullable: false } },
      operations: { create: {}, read: {} } } } };
  fs.mkdirSync(path.join(project, "specs", "design", "capabilities", "notes"), { recursive: true });
  fs.writeFileSync(path.join(project, "specs", "design", "capabilities", "notes", "design.json"), JSON.stringify(design));
  // The design is incomplete on purpose: what matters is that it is validated, by the shipped schema,
  // so the problems are the design's (no rules, no pages…), not a missing schema.
  const problems = (() => { try { loadModel(path.join(project, "specs")); return []; } catch (e) { return e.problems ?? [e.message]; } })();
  assert.ok(problems.length > 0, "an incomplete design is refused");
  assert.ok(problems.every((p) => !/to validate the design against/.test(p)), `the schema was found: ${problems.join("; ")}`);
  assert.ok(problems.some((p) => /has no pages/.test(p)), "the shipped schema's own requirements are applied");
});
