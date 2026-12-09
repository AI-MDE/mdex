// The workflows (src/meta/WorkflowDefinitions.ts): a capability design's `processes` (the capability design schema's,
// as built on the bpmn-process-mode branch), each a BPMN 2.0 file beside the design. Workflow is OWF's: OWF runs them;
// the runtime checks they are there and are BPMN, and serves them at /meta/workflow (mde runtime-schemas.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadModel } from "../src/meta/model.ts";
import { WorkflowDefinitions } from "../src/meta/WorkflowDefinitions.ts";

const BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="defs" targetNamespace="http://mde/sales">
  <bpmn:process id="order-fulfilment" isExecutable="true">
    <bpmn:startEvent id="start" />
    <bpmn:userTask id="pick" name="Pick the order" />
    <bpmn:endEvent id="end" />
    <bpmn:sequenceFlow id="f1" sourceRef="start" targetRef="pick" />
    <bpmn:sequenceFlow id="f2" sourceRef="pick" targetRef="end" />
  </bpmn:process>
</bpmn:definitions>
`;
const req = "specs/requirements/capabilities/sales";
const id = { title: "Id", businessType: "uuid", column: "id", type: "uuid", nullable: false, key: "primary" };
const design = (processes) => ({
  type: "capability-design", capability: "sales", realizes: `${req}/overview.md`,
  entities: { Order: { realizes: `${req}/order.md`, title: "Order", description: "An order.", storage: { table: "orders" },
    attributes: { id, number: { title: "Number", businessType: "string", column: "number", type: "text", nullable: false } },
    relationships: {}, label: ["number"], states: null, operations: { create: { inputs: [], outputs: "record" }, read: { inputs: [], outputs: "record" } } } },
  rules: {}, useCases: {}, pages: {}, processes,
});
const fulfilment = { "order-fulfilment": { realizes: `${req}/workflows/order-fulfilment.md`, title: "Order fulfilment", version: "1", file: "processes/order-fulfilment.bpmn" } };

function app(processes, bpmn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-"));
  const dir = path.join(root, "specs", "design", "capabilities", "sales");
  fs.mkdirSync(path.join(dir, "processes"), { recursive: true });
  fs.writeFileSync(path.join(dir, "design.json"), JSON.stringify(design(processes)));
  if (bpmn !== undefined) fs.writeFileSync(path.join(dir, "processes", "order-fulfilment.bpmn"), bpmn);
  return { specs: path.join(root, "specs"), file: path.join(dir, "design.json") };
}

test("a design with its processes loads (the schema's processes section), and each process is served with its BPMN", () => {
  const { specs, file } = app(fulfilment, BPMN);
  assert.ok(loadModel(specs).entities.has("Order"), "the capability design schema takes processes");
  const wf = WorkflowDefinitions.load([file]).toJSON();
  assert.match(wf.engine, /OWF/);
  assert.deepEqual(wf.processes.map((p) => [p.capability, p.key, p.version, p.file]), [["sales", "order-fulfilment", "1", "specs/design/capabilities/sales/processes/order-fulfilment.bpmn"]]);
  assert.match(wf.processes[0].bpmn, /<bpmn:process id="order-fulfilment"/);
});

test("a process whose file is missing, or is not BPMN 2.0, is refused, every problem listed", () => {
  const missing = app(fulfilment);
  assert.throws(() => WorkflowDefinitions.load([missing.file]), (e) => /no processes\/order-fulfilment\.bpmn/.test(e.problems.join()));
  const notBpmn = app(fulfilment, "<definitions><flow/></definitions>");
  assert.throws(() => WorkflowDefinitions.load([notBpmn.file]), (e) => /not a BPMN 2\.0 process/.test(e.problems.join()));
});

test("a design with no processes has none", () => {
  const { file } = app(undefined);
  assert.deepEqual(WorkflowDefinitions.load([file]).processes, []);
});
