// The insurance test bed on the MDE runtime, with BPMN processes (@ai-mde/process-bpmn): a submitted
// claim starts its process (the design's subscription claim-handling-starts); the process calls
// Claim.verifyCoverage and gives its assessment to the assessors as a work item; completing that work
// item advances it (process-task-completes); the payment's confirmation ends it (payment-confirms-claim).
//
// The engine reaches the application only through its API, signed in as its own user
// (PROCESS_ENGINE_EMAIL, PROCESS_ENGINE_PASSWORD). Its state is in PostgreSQL when PROCESS_DATABASE_URL
// is set, else in memory (gone when the application stops).
import fs from "node:fs";
import path from "node:path";
import { Application, Component } from "@ai-mde/runtime";
import type { Container, ProcessEngine } from "@ai-mde/runtime";
import { MemoryDocumentStore } from "@ai-mde/bpmn-server";
import { BpmnProcessPlugin, HttpApplicationApi, PostgresDocumentStore } from "@ai-mde/process-bpmn";
import { Claim } from "./Claim.ts";

export const entityClasses = { Claim };

type Deployment = { version: string; file: string };

export class InsuranceApplication extends Application {
  entityClasses = entityClasses;

  configure(c: Container): void {
    c.registerPlugin(BpmnProcessPlugin.create(async () => {
      const log = this.log.for("process");
      return {
        api: new HttpApplicationApi({
          baseUrl: `http://127.0.0.1:${this.port}`,
          credentials: { email: this.config.get("PROCESS_ENGINE_EMAIL") ?? "", password: this.config.get("PROCESS_ENGINE_PASSWORD") ?? "" },
        }),
        store: this.processStore(),
        serverId: this.config.get("PROCESS_SERVER_ID") || undefined,
        workItemTypes: { process: () => "ClaimHandling", task: () => "Task" },
        log: { warn: (m: string) => log.warn(m), error: (m: string) => log.error(m) },
      };
    }));
  }

  /** Where the engine keeps its state: the application's PostgreSQL, or memory. */
  processStore(): unknown {
    const url = this.config.get("PROCESS_DATABASE_URL");
    return url ? new PostgresDocumentStore({ connectionString: url }) : new MemoryDocumentStore();
  }

  /** Deploys the processes app/processes/processes.json names (a version deployed before is a repeat). */
  async onStart(): Promise<void> {
    const engine = await this.get<ProcessEngine>(Component.ProcessEngine);
    const dir = path.join(this.config.folders.app, "processes");
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "processes.json"), "utf8")) as Record<string, Deployment | string>;
    for (const [processKey, deployment] of Object.entries(manifest)) {
      if (typeof deployment === "string") continue;
      await engine.deploy({ processKey, version: deployment.version, bpmnXml: fs.readFileSync(path.join(dir, deployment.file), "utf8") }, { principalId: "system" });
    }
  }
}

if (import.meta.main) Application.main(InsuranceApplication);
