// The model loader (src/meta/model.ts): the application's model from its design alone.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import { loadModel, hasModel, ModelError, loadApplication, OnModelError } from "../src/meta/index.ts";
import { Config } from "../src/app/Config.ts";
import { loadSeed } from "../src/engine/seed.js";
import { JsonStore } from "../src/store/JsonStore.ts";
import { createEngine } from "../src/engine/Engine.ts";

// The Method files the model needs (the design schema, the Feature catalog), as an application has them.
const METHOD = fileURLToPath(new URL("./fixtures/method", import.meta.url));

const req = "specs/requirements/capabilities/projects";
const design = () => ({
  type: "capability-design",
  capability: "projects",
  realizes: `${req}/overview.md`,
  entities: {
    Project: {
      realizes: `${req}/project/project.md`,
      title: "Project", description: "A piece of client work.",
      storage: { table: "projects" },
      attributes: {
        id: { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" },
        name: { title: "Name", businessType: "string", column: "name", type: "text", nullable: false },
        budget: { title: "Budget", description: "In euros.", businessType: "decimal", column: "budget", type: "numeric(12,2)", nullable: true },
        status: { title: "Status", businessType: "enum", values: ["Open", "Closed", "Cancelled"], column: "status", type: "text", nullable: false, default: "Open" },
        closedOn: { title: "Closed on", businessType: "date", column: "closed_on", type: "date", nullable: true },
      },
      relationships: {},
      label: ["name"],
      states: {
        attribute: "status", values: ["Open", "Closed", "Cancelled"], initial: "Open",
        transitions: [{ from: "Open", to: "Closed", operation: "close" }, { from: "Open", to: "Cancelled", operation: "close" }],
      },
      operations: {
        create: { inputs: ["name", "budget"], outputs: "record", enforces: [{ rule: "budget-set", where: "service", refusal: { status: 422, code: "business-rule" } }] },
        read: { inputs: [], outputs: "record" },
        close: { title: "Close", inputs: [], outputs: "record" },
      },
    },
    Assignment: {
      realizes: `${req}/project/assignment.md`,
      title: "Assignment", plural: "Assignments", description: "Someone on a project.",
      storage: { table: "assignments" },
      attributes: {
        id: { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" },
        person: { title: "Person", businessType: "string", column: "person", type: "text", nullable: false },
      },
      relationships: { onProject: { title: "Project", column: "project_id", references: "Project", nullable: false, onDelete: "restrict", index: true } },
      label: ["person"],
      states: null,
      operations: { create: { inputs: ["person", "onProject"], outputs: "record", enforces: [{ rule: "capacity", where: "service", refusal: { status: 422, code: "business-rule" } }] } },
    },
  },
  rules: {
    "budget-set": { realizes: `${req}/project/project.md`, title: "Budget set", text: "A project starts with a budget.", entity: "Project", kind: "precondition", when: { budget: { condition: "present" } }, message: "Give the project a budget." },
    "closed-on": { realizes: `${req}/project/project.md`, title: "Closed on", text: "A closed project has its closing date.", entity: "Project", kind: "constraint", when: { status: "Closed" }, forbid: { closedOn: "absent" }, message: "A closed project needs its closing date." },
    capacity: { realizes: "specs/requirements/rules/capacity.md", title: "Capacity", text: "No one works on more than three projects.", entity: "Assignment", kind: "code", method: "withinCapacity", message: "Already on three projects." },
  },
  useCases: {
    "staff-project": {
      realizes: `${req}/use-cases/staff-project.md`, title: "Staff a project", goal: "Put people on a project.",
      steps: ["Open the project.", "Add each person."], actors: ["coordinator"],
      operations: ["Project.read", "Assignment.create"], pages: ["project"],
    },
  },
  pages: {
    project: {
      realizes: "specs/design/page-set.md#project", title: "Project", route: "/projects/:id", kind: "detail", entity: "Project",
      roles: ["coordinator"], fields: ["name", "budget", "status"], actions: ["Project.close"], links: [],
      measures: [{ title: "Open projects", entity: "Project", aggregate: "count", where: { status: "Open" } }],
    },
  },
});

function app(designs, authorization) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "model-"));
  fs.cpSync(METHOD, path.join(root, "method"), { recursive: true });   // the application's own Method copy
  for (const [capability, json] of Object.entries(designs)) {
    fs.mkdirSync(path.join(root, "specs", "design", "capabilities", capability), { recursive: true });
    fs.writeFileSync(path.join(root, "specs", "design", "capabilities", capability, "design.json"), JSON.stringify(json));
  }
  if (authorization) fs.writeFileSync(path.join(root, "specs", "design", "authorization.json"), JSON.stringify(authorization));
  // The application's code: the method its code rule names.
  fs.mkdirSync(path.join(root, "app", "backend"), { recursive: true });
  fs.writeFileSync(path.join(root, "app", "backend", "app.mjs"), "export const entityClasses = { Assignment: { withinCapacity: () => true } };\n");
  return path.join(root, "specs");
}

test("loadModel: entities as the engine runs them, from the design alone", () => {
  const model = loadModel(app({ projects: design() }));
  const project = model.entities.get("Project");
  assert.equal(project.title, "Project");
  assert.equal(project.plural, "Projects");
  assert.equal(project.description, "A piece of client work.");
  assert.equal(project.key, "id");
  assert.deepEqual(project.attributes.id, { type: "uuid", label: "Id", column: "id", generated: true, required: true });
  assert.deepEqual(project.attributes.name, { type: "string", label: "Name", column: "name", required: true });
  assert.deepEqual(project.attributes.budget, { type: "number", label: "Budget", column: "budget", description: "In euros." });
  assert.deepEqual(project.attributes.status, { type: "enum", label: "Status", column: "status", values: ["Open", "Closed", "Cancelled"], default: "Open", required: true });
  assert.equal(project.display, "name");
  assert.deepEqual(project.states, { initial: "Open", values: ["Open", "Closed", "Cancelled"] });
  assert.equal(project.stateAttribute, "status");
  // One operation to two states is one transition per target.
  assert.deepEqual(Object.keys(project.transitions).sort(), ["closeCancelled", "closeClosed"]);
  assert.deepEqual(Object.keys(project.operations).sort(), ["closeCancelled", "closeClosed", "create", "get", "list"]);
  assert.deepEqual(project.operations.create.rules, ["budget-set"]);
  assert.equal(project.rules["closed-on"].kind, "constraint");
  assert.equal(project.rules["closed-on"].message, "A closed project needs its closing date.");
  // A relationship is a reference by its name; the parent side is derived.
  const assignment = model.entities.get("Assignment");
  assert.deepEqual(assignment.attributes.onProject, { type: "reference", entity: "Project", label: "Project", column: "project_id", required: true });
  assert.equal(project.relationships.assignments.foreignKey, "onProject");
  assert.equal(assignment.rules.capacity.kind, "code");
  assert.deepEqual(assignment.operations.create.rules, ["capacity"]);   // its Entity Class's method decides it
  // Where each came from: its requirement, for clients that open it.
  assert.match(model.entities.sourceFiles.get("Project"), /project[\\/]project\.md$/);
});

test("loadModel: rules, use cases, pages, and roles", () => {
  const specs = app({ projects: design() }, {
    $comment: "generated",
    roles: { coordinator: { title: "Coordinator", description: "Staffs projects." } },
    Project: { read: ["coordinator"] },
    Assignment: { create: ["coordinator"], read: ["coordinator"] },
  });
  const model = loadModel(specs);
  assert.deepEqual([...model.rules.keys()].sort(), ["budget-set", "capacity", "closed-on"]);
  const useCase = model.useCases.get("Staff a project");
  assert.equal(useCase.goal, "Put people on a project.");
  assert.deepEqual(useCase.flow, ["Open the project.", "Add each person."]);
  assert.deepEqual(useCase.operations.map((o) => `${o.entity}.${o.operation}`), ["Project.read", "Assignment.create"]);
  assert.equal(model.pages.get("project").measures[0].aggregate, "count");
  assert.deepEqual(model.roles.get("coordinator"), { id: "coordinator", title: "Coordinator", description: "Staffs projects." });
  // The grants apply; `roles` is not an entity.
  assert.deepEqual(model.entities.get("Assignment").authorization.create, { coordinator: "Yes" });
  assert.deepEqual(model.capabilities, ["projects"]);
  assert.equal(model.files.length, 2);
});

test("loadModel: the engine enforces the design's rules, with their messages", async () => {
  const { entities } = loadModel(app({ projects: design() }));
  const engine = createEngine({ entities, store: new JsonStore({ entities }) });
  await assert.rejects(engine.run("Project", "create", { data: { name: "Apollo" } }), /Give the project a budget/);
  const apollo = await engine.run("Project", "create", { data: { name: "Apollo", budget: 1000 } });
  assert.equal(apollo.status, "Open");
  await assert.rejects(engine.run("Project", "closeClosed", { id: apollo.id }), /needs its closing date/);
  const cancelled = await engine.run("Project", "closeCancelled", { id: apollo.id });
  assert.equal(cancelled.status, "Cancelled");
});

test("loadModel: an invalid design does not load, and every problem is named with its file", () => {
  const broken = design();
  delete broken.entities.Project.title;
  broken.entities.Project.attributes.status.values = undefined;
  broken.entities.Assignment.operations.create.enforces[0].rule = "no-such-rule";
  assert.throws(() => loadModel(app({ projects: broken })), (e) => {
    assert.ok(e instanceof ModelError);
    assert.ok(e.problems.some((p) => /design\.json: \.entities\.Project: has no title/.test(p)), e.message);
    assert.ok(e.problems.some((p) => /attributes\.status: has no values/.test(p)), e.message);
    return true;
  });
  const unknownRule = design();
  unknownRule.entities.Assignment.operations.create.enforces[0].rule = "no-such-rule";
  assert.throws(() => loadModel(app({ projects: unknownRule })), /Assignment\.create enforces no-such-rule, which is not a designed rule/);
  const wrongFolder = design();
  assert.throws(() => loadModel(app({ elsewhere: wrongFolder })), /names the capability projects, not its folder's elsewhere/);
});

test("loadModel: an entity designed in two capabilities is a problem; no design is an empty model", () => {
  const second = design();
  second.capability = "other";
  assert.throws(() => loadModel(app({ projects: design(), other: second })), /the entity Project is designed in more than one capability/);
  const empty = app({});
  assert.equal(hasModel(empty), false);
  const model = loadModel(empty);
  assert.equal(model.entities.size, 0);
  assert.equal(model.useCases.size, 0);
});

test("loadApplication: the design when there is one; the requirements for an application not yet designed", async () => {
  const designed = await loadApplication(app({ projects: design() }));
  assert.equal(designed.source, "design");
  assert.equal(designed.rules.size, 3);
  // No design: the requirement readers, as before.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "model-req-"));
  const abe = path.join(root, "specs", "requirements", "capabilities", "sales", "order");
  fs.mkdirSync(abe, { recursive: true });
  fs.writeFileSync(path.join(abe, "order.md"), [
    "---", "type: entity", "title: Order", "---", "", "# Order", "", "## Attributes", "",
    "| Attribute | Type | Required | Description |", "|---|---|---|---|", "| id | uuid | Yes | Identity. |", "| number | string | Yes | Order number. |", "",
  ].join("\n"));
  const undesigned = await loadApplication(path.join(root, "specs"));
  assert.equal(undesigned.source, "requirements");
  assert.deepEqual([...undesigned.entities.keys()], ["Order"]);
  // An invalid design is not passed over for the requirements: it does not load.
  const broken = design();
  delete broken.entities.Project.title;
  await assert.rejects(loadApplication(app({ projects: broken })), ModelError);
});

test("loadSeed: a field written as the column the design stores it in is the attribute stored there", async () => {
  const specs = app({ projects: design() });
  const { entities } = await loadApplication(specs);   // with its Entity Classes: the capacity rule's method
  const store = new JsonStore({ entities }), engine = createEngine({ entities, store });
  const seed = path.join(path.dirname(specs), "seed.json");
  fs.writeFileSync(seed, JSON.stringify({
    projects: [{ id: "p1", name: "Apollo", budget: 10 }],
    assignments: [{ id: "a1", person: "Ada", project_id: "p1" }, { id: "a2", person: "Grace", projectId: "p1" }],
  }));
  assert.equal(await loadSeed(engine, seed), 3);
  assert.deepEqual((await store.all("Assignment")).map((a) => a.onProject), ["p1", "p1"]);
});

test("loadModel: a code rule with no method, or a condition enforced by another entity, does not load", () => {
  const noMethod = design();
  delete noMethod.rules.capacity.method;
  assert.throws(() => loadModel(app({ projects: noMethod })), /capacity is a code rule with no method/);
  const elsewhere = design();
  elsewhere.entities.Assignment.operations.create.enforces.push({ rule: "budget-set", where: "service", refusal: { status: 422, code: "business-rule" } });
  assert.throws(() => loadModel(app({ projects: elsewhere })), /enforces budget-set, a precondition rule of Project/);
});

test("loadModel: an Authorization that leaves out an entity does not load", () => {
  assert.throws(() => loadModel(app({ projects: design() }, { Project: { read: ["manager"] } })), /names no grants for Assignment/);
});

// ---- the design's faults: refused with the reason (MODEL_ERROR=stop), or the faulty part left out (leave-out)
const faulty = (change) => { const d = design(); change(d); return app({ projects: d }); };
const problemsOf = (specs) => { try { loadModel(specs); return []; } catch (e) { assert.ok(e instanceof ModelError); return e.problems; } };

test("@holds:value-names an enum's codes carry their names to the model", () => {
  const specs = faulty((d) => { d.entities.Project.attributes.status.valueNames = { Open: "Open for work", Closed: "Done" }; });
  assert.deepEqual(loadModel(specs).entities.get("Project").attributes.status.valueNames, { Open: "Open for work", Closed: "Done" });
});

test("@holds:value-names-declared @never:value-names-declared a name for a value the attribute doesn't declare is refused", () => {
  const specs = faulty((d) => { d.entities.Project.attributes.status.valueNames = { Opn: "Open" }; });
  assert.match(problemsOf(specs).join("\n"), /Project\.status names values it doesn't declare \(Opn\)/);
});

test("@holds:transition-declared-states @never:transition-declared-states a transition from a state the entity doesn't declare is refused", () => {
  const specs = faulty((d) => { d.entities.Project.states.transitions.push({ from: "Open, Closed", to: "Cancelled", operation: "drop" }); });
  assert.match(problemsOf(specs).join("\n"), /transition drop leaves "Open, Closed", not one of its states/);
});

test("@holds:one-column-one-field @never:one-column-one-field a reference kept also as an attribute in its column is refused", () => {
  const specs = faulty((d) => { d.entities.Assignment.attributes.projectId = { title: "Project id", businessType: "string", column: "project_id", type: "text", nullable: true }; });
  assert.match(problemsOf(specs).join("\n"), /Assignment stores projectId and onProject in the same column project_id/);
});

test("@holds:model-error-stop @holds:model-error-leave-out stop refuses the design; leave-out leaves out only the faulty part, and says so", () => {
  const specs = faulty((d) => { d.entities.Project.attributes.status.valueNames = { Opn: "Open" }; d.entities.Assignment.attributes.projectId = { title: "Project id", businessType: "string", column: "project_id", type: "text", nullable: true }; });
  assert.equal(problemsOf(specs).length, 2, "stop: both faults, nothing loaded");
  const model = loadModel(specs, { onModelError: OnModelError.LeaveOut });
  assert.equal(model.entities.get("Project").attributes.status.valueNames, undefined, "the names left out");
  assert.ok(model.entities.get("Project").attributes.status.values.length, "the attribute itself kept");
  assert.equal(model.entities.get("Assignment").attributes.projectId, undefined, "the attribute beside the relationship left out");
  assert.ok(model.entities.get("Assignment").attributes.onProject, "the relationship kept");
  assert.equal(model.designProblems.length, 2);
  assert.ok(model.designProblems.every((p) => /\[left out: .+\]$/.test(p)), "each fault says what it left out");
});

test("@holds:blocked-port @never:blocked-port a port browsers refuse is never the application's", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "port-"));
  assert.throws(() => new Config(dir, { port: 4045 }), /4045 is a port browsers and fetch refuse/);
  assert.equal(new Config(dir, { port: 4046 }).port, 4046);
});
