// The application's workflows (mde specs/design/framework/runtime-schemas.md, the `workflow` part): each capability
// design's `processes` (the capability design schema's, as built on the bpmn-process-mode branch), each a native
// BPMN 2.0 file beside the design (specs/design/capabilities/<capability>/processes/<key>.bpmn). Workflow is OWF's
// (bpmnServer4): OWF runs these and owns their instances and tasks; the runtime reads them, checks they are there and
// are BPMN, and serves them at /meta/workflow. It does not execute them.
import fs from "node:fs";
import path from "node:path";
import { ModelError } from "./ModelError.ts";

export type ProcessDefinition = {
  capability: string; key: string; title: string; version: string; realizes: string; file: string;
  /** The BPMN 2.0 XML, as written. */
  bpmn: string;
};

export class WorkflowDefinitions {
  readonly processes: ProcessDefinition[];

  constructor(processes: ProcessDefinition[]) {
    this.processes = processes;
  }

  /** The processes of the capability designs (`designFiles`: their design.json files); throws a ModelError listing every problem. */
  static load(designFiles: string[]): WorkflowDefinitions {
    const processes: ProcessDefinition[] = [];
    const problems: string[] = [];
    for (const file of designFiles) {
      let design: { processes?: Record<string, { title: string; version: string; realizes: string; file: string }> };
      try { design = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; } // the model loader reports a bad design
      const capability = path.basename(path.dirname(file));
      for (const [key, p] of Object.entries(design.processes ?? {})) {
        const bpmnFile = path.join(path.dirname(file), p.file);
        if (!fs.existsSync(bpmnFile)) { problems.push(`${file}: process ${key}: no ${p.file}`); continue; }
        const bpmn = fs.readFileSync(bpmnFile, "utf8");
        // BPMN 2.0: its definitions element, in the OMG namespace, with a process in it.
        if (!/<(\w+:)?definitions[\s>]/.test(bpmn) || !bpmn.includes("http://www.omg.org/spec/BPMN/20100524/MODEL") || !/<(\w+:)?process[\s>]/.test(bpmn)) {
          problems.push(`${bpmnFile}: not a BPMN 2.0 process (its definitions in the OMG BPMN namespace, with a process)`);
          continue;
        }
        processes.push({ capability, key, title: p.title, version: p.version, realizes: p.realizes, file: path.posix.join("specs/design/capabilities", capability, p.file), bpmn });
      }
    }
    if (problems.length) throw new ModelError(problems);
    return new WorkflowDefinitions(processes.sort((a, b) => a.key.localeCompare(b.key)));
  }

  /** As /meta/workflow serves it: who runs them, and each process with its BPMN. */
  toJSON() {
    return { engine: "OWF (bpmnServer4): runs these definitions and owns their instances and tasks", processes: this.processes };
  }
}
