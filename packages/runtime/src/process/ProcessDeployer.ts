// The application's processes, deployed when it starts: app/processes/processes.json names each
// process key, the version deployed, and its BPMN file. A version deployed before is a repeat; a
// changed file under a deployed version is refused by the engine (a deployed revision never
// changes), and the start with it: give the changed definition a new version.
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

  static async deploy(engine: ProcessEngine, folder: string, principalId: string): Promise<ProcessDeployment[]> {
    const deployments = ProcessDeployer.deploymentsIn(folder);
    for (const d of deployments) {
      await engine.deploy({ processKey: d.processKey, version: d.version, bpmnXml: fs.readFileSync(d.file, "utf8") }, { principalId });
    }
    return deployments;
  }
}
