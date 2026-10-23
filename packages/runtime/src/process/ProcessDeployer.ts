// The application's processes, deployed when it starts: those its design names (each capability's
// design.json `processes`: key, version, its BPMN file beside the design; the Method's Executable
// workflow Feature), and those app/processes/processes.json names (key, version, file), which win
// for the same key. A version deployed before is a repeat; a changed file under a deployed version is
// refused by the engine (a deployed revision never changes), and the start with it: give the changed
// definition a new version.
import fs from "node:fs";
import path from "node:path";
import type { ProcessEngine } from "./ProcessEngine.ts";

export type ProcessDeployment = { processKey: string; version: string; file: string };

export class ProcessDeployer {
  static readonly MANIFEST = "processes.json";

  /** The deployments the folder's manifest names; none when it has no manifest. */
  static deploymentsIn(folder: string): ProcessDeployment[] {
    const manifest = path.join(folder, ProcessDeployer.MANIFEST);
    if (!fs.existsSync(manifest)) return [];
    const given = JSON.parse(fs.readFileSync(manifest, "utf8")) as Record<string, unknown>;
    const out: ProcessDeployment[] = [];
    for (const [processKey, entry] of Object.entries(given)) {
      if (processKey.startsWith("$")) continue;
      const e = entry as { version?: unknown; file?: unknown };
      if (!e || typeof e.version !== "string" || typeof e.file !== "string") throw new Error(`${manifest}: ${processKey} needs { "version": "<version>", "file": "<file>.bpmn" }`);
      out.push({ processKey, version: e.version, file: path.join(folder, e.file) });
    }
    return out;
  }

  /** The deployments the design names: each capability's `processes`, its file beside its design.json. */
  static deploymentsOfDesign(specs: string): ProcessDeployment[] {
    const root = path.join(specs, "design", "capabilities");
    if (!fs.existsSync(root)) return [];
    const out: ProcessDeployment[] = [];
    for (const c of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const designFile = path.join(root, c.name, "design.json");
      if (!fs.existsSync(designFile)) continue;
      const design = JSON.parse(fs.readFileSync(designFile, "utf8")) as { processes?: Record<string, { version?: unknown; file?: unknown }> };
      for (const [processKey, p] of Object.entries(design.processes ?? {})) {
        if (typeof p.version !== "string" || typeof p.file !== "string") throw new Error(`${designFile}: processes.${processKey} needs a version and a file`);
        const file = path.join(root, c.name, p.file);
        if (!fs.existsSync(file)) throw new Error(`${designFile}: processes.${processKey}'s file ${p.file} does not exist`);
        out.push({ processKey, version: p.version, file });
      }
    }
    return out;
  }

  /** The design's processes, then app/processes's, which win for the same key. */
  static deployments(specs: string, folder: string): ProcessDeployment[] {
    const byKey = new Map<string, ProcessDeployment>();
    for (const d of [...ProcessDeployer.deploymentsOfDesign(specs), ...ProcessDeployer.deploymentsIn(folder)]) byKey.set(d.processKey, d);
    return [...byKey.values()];
  }

  static async deploy(engine: ProcessEngine, folder: string, principalId: string, specs?: string): Promise<ProcessDeployment[]> {
    const deployments = specs ? ProcessDeployer.deployments(specs, folder) : ProcessDeployer.deploymentsIn(folder);
    for (const d of deployments) {
      await engine.deploy({ processKey: d.processKey, version: d.version, bpmnXml: fs.readFileSync(d.file, "utf8") }, { principalId });
    }
    return deployments;
  }
}
