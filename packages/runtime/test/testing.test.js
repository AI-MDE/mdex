// The scenario runner and its generic steps (src/testing/): a feature against a small application.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runScenarios, parseFeature } from "../src/testing/index.ts";

const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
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
        update: { inputs: ["age"], outputs: "record" },
      },
    },
  },
  rules: { "name-unique": { realizes: "specs/requirements/capabilities/people/person/person.md", title: "Name unique", text: "No two people share a name.", entity: "Person", kind: "unique", attributes: ["name"], message: "Someone already has this name." } },
  useCases: {}, pages: {},
};
const FEATURE = `@rule:name-unique
Feature: Names are unique
  Background:
    Given these People exist:
      | name |
      | Ada  |

  Scenario: A new name is accepted
    When the clerk creates a Person:
      | Name  | age |
      | Grace | 36  |
    Then it is accepted
    And the Person "Grace" has:
      | age |
      | 36  |

  Scenario: A taken name is refused
    When the clerk creates a Person:
      | name |
      | Ada  |
    Then it is refused 409 by rule name-unique
    And there is 1 Person

  Scenario: A wrong expectation fails, and says why
    When the clerk creates a Person:
      | name |
      | Ada  |
    Then it is accepted

  Scenario: A step nobody wrote is undefined
    When the clerk paints a Person

  @person.update @person.fly @nonsense
  Scenario: Tags that claim too much
    When the clerk lists the People
    Then they see 1 Person
`;

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scenarios-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });
  fs.mkdirSync(path.join(root, "specs", "design", "capabilities", "people"), { recursive: true });
  fs.writeFileSync(path.join(root, "specs", "design", "capabilities", "people", "design.json"), JSON.stringify(design));
  fs.writeFileSync(path.join(root, "specs", "design", "authorization.json"), JSON.stringify({ roles: { clerk: { title: "Clerk" } }, Person: { create: ["clerk"], read: ["clerk"], update: ["clerk"] } }));
  fs.mkdirSync(path.join(root, "app", "tests", "features"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "tests", "features", "names.feature"), FEATURE);
  return root;
}

test("gherkin: tags, background, scenarios, steps with And, and tables", () => {
  const f = parseFeature(FEATURE, "names.feature");
  assert.equal(f.name, "Names are unique");
  assert.equal(f.background.steps[0].table[1][0], "Ada");
  assert.equal(f.scenarios.length, 5);
  assert.deepEqual(f.scenarios[0].tags, ["@rule:name-unique"]);
  assert.equal(f.scenarios[0].steps[2].keyword, "Then", "And continues the step before it");
});

test("runScenarios: each scenario on an empty store, through the API as its role; results as Cucumber JSON", async () => {
  const run = await runScenarios({ project: project() });
  assert.equal(run.passed, 3);
  assert.equal(run.failed, 2);
  const [feature] = run.features;
  assert.equal(feature.uri, "app/tests/features/names.feature");
  const [accepted, refused, wrong, undefinedStep] = feature.elements;
  assert.ok(accepted.steps.every((s) => s.result.status === "passed"), "a column may be the attribute's title");
  assert.ok(refused.steps.every((s) => s.result.status === "passed"), "the background seeded Ada again: each scenario starts empty");
  assert.match(wrong.steps.at(-1).result.error_message, /refused 409 duplicate by rule name-unique/);
  assert.equal(undefinedStep.steps.at(-1).result.status, "undefined");
});

test("coverage: what the scenarios performed, against the model; tags that name nothing, or claim what was not done", async () => {
  const { coverage } = await runScenarios({ project: project() });
  assert.deepEqual(coverage.operations, { total: 3, covered: 2, missing: ["Person.update"] }, "create and read were performed and accepted");
  assert.deepEqual(coverage.rules, { total: 1, proven: 1, missing: [] }, "refused by the rule, and held, in scenarios tagged with it");
  assert.equal(coverage.pages.notMeasured, "no browser scenarios ran (@e2e)");
  const problems = coverage.problems.join("\n");
  assert.match(problems, /tagged @person\.update, but the scenario never performed it/);
  assert.match(problems, /@person\.fly: Person has no operation fly/);
  assert.match(problems, /@nonsense names no use case, operation, rule, or page/);
});
