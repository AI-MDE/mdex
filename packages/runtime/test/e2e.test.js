// The browser layer (src/testing/browser.ts): the same phrases, tagged @e2e, on a fixture application
// that follows the five conventions; screenshots, the storyboard, and the pages used.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runScenarios } from "../src/testing/index.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const PAGES = fileURLToPath(new URL("./fixtures/pages", import.meta.url));
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const page = (anchor, route, kind, actions) => ({ realizes: `specs/design/page-set.md#${anchor}`, title: anchor, route, kind, entity: "Person", roles: ["clerk"], fields: ["name"], actions, links: [] });
const design = {
  type: "capability-design", capability: "people", realizes: "specs/requirements/capabilities/people/overview.md",
  entities: {
    Person: {
      realizes: "specs/requirements/capabilities/people/person/person.md", title: "Person", plural: "People", description: "Someone.",
      storage: { table: "people" },
      attributes: { id, name: { title: "Name", businessType: "string", column: "name", type: "text", nullable: false }, age: { title: "Age", businessType: "integer", column: "age", type: "integer", nullable: true } },
      relationships: {}, label: ["name"], states: null,
      operations: {
        create: { inputs: ["name", "age"], outputs: "record", enforces: [{ rule: "name-unique", where: "database", refusal: { status: 409, code: "duplicate" } }] },
        read: { inputs: [], outputs: "record" },
      },
    },
  },
  rules: { "name-unique": { realizes: "specs/requirements/capabilities/people/person/person.md", title: "Name unique", text: "No two people share a name.", entity: "Person", kind: "unique", attributes: ["name"], message: "Someone already has this name." } },
  useCases: {},
  pages: { people: page("people", "/people", "list", []), "new-person": page("new-person", "/people/new", "form", ["Person.create"]) },
};
const FEATURE = `Feature: People, through the pages
  Background:
    Given these People exist:
      | name |
      | Ada  |

  @e2e @person.create @page:new-person
  Scenario: The clerk adds a person
    When the clerk creates a Person:
      | Name  | Age |
      | Grace | 36  |
    Then it is accepted
    And there are 2 People
    When the clerk lists the People
    Then they see 2 People
    And they see "Grace"

  @e2e @rule:name-unique
  Scenario: A taken name is refused on the page
    When the clerk creates a Person:
      | name |
      | Ada  |
    Then it is refused by rule name-unique
    And there is 1 Person
`;

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "people"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "people", "design.json"), JSON.stringify(design));
  fs.writeFileSync(path.join(root, "specs", "design", "authorization.json"), JSON.stringify({ roles: { clerk: { title: "Clerk" } }, Person: { create: ["clerk"], read: ["clerk"] } }));
  fs.mkdirSync(path.join(root, "app", "tests", "features"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "tests", "features", "people.feature"), FEATURE);
  return root;
}

test("browser: the same phrases on the pages; screenshots after each When; the storyboard; pages used", async () => {
  const root = project();
  const run = await runScenarios({ project: root, pages: PAGES });
  const problems = run.features[0].elements.flatMap((e) => e.steps.filter((s) => s.result.status !== "passed").map((s) => `${e.name}: ${s.name}: ${s.result.error_message}`));
  assert.deepEqual(problems, []);
  assert.equal(run.passed, 2);
  const shots = path.join(root, "evidence", "tests", "screenshots", "e2e", "people-through-the-pages");
  assert.ok(fs.readdirSync(path.join(shots, "the-clerk-adds-a-person")).some((f) => /^01-.*\.png$/.test(f)), "a screenshot after the first When");
  const board = fs.readFileSync(path.join(root, "evidence", "tests", "e2e.md"), "utf8");
  assert.match(board, /## The clerk adds a person/);
  assert.match(board, /!\[the end\]\(screenshots\/e2e\/people-through-the-pages\//);
  assert.deepEqual(run.coverage.pages, { total: 2, used: 2, missing: [] }, "the list and the form were used");
  assert.deepEqual(run.coverage.operations.missing, [], "create and read, through the pages");
  assert.deepEqual(run.coverage.rules.missing, []);
});
