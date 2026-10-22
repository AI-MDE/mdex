// The adapter as the MDE runtime installs it (MDE_PROCESSES=bpmn): the runtime calls
// `createProcessEngine(host)` and gets the engine, configured from the application's settings:
//
//   the engine's state   in the application's own database: PostgreSQL (MDE_PERSISTENCE=postgres:
//                        DATABASE_URL or DB_*, a table mde_bpmn_documents, or PROCESS_TABLE), else a
//                        file beside its JSON data (process-engine.json); PROCESS_DATABASE_URL puts it
//                        in that PostgreSQL whatever the records' store; PROCESS_STORE=memory in memory
//   the application      its API on its own port, as the engine's principal (the runtime's machine
//                        token, PROCESS_ENGINE_ROLE)
//   work item types      a process's: the WorkItemType whose `process` is its key (else
//                        PROCESS_WORK_ITEM_TYPE, default Process); its tasks': PROCESS_TASK_TYPE (Task)
//   assignment types     PROCESS_RESPONSIBLE_TYPE (Responsible), PROCESS_CANDIDATE_TYPE (Candidate)
import path from "node:path";
import type { ProcessHost } from "@ai-mde/runtime";
import { MemoryDocumentStore } from "@ai-mde/bpmn-server";
import { BpmnProcessEngine } from "./BpmnProcessEngine.ts";
import { HttpApplicationApi } from "./HttpApplicationApi.ts";
import { PostgresDocumentStore } from "./PostgresDocumentStore.ts";
import { FileDocumentStore } from "./FileDocumentStore.ts";

export class RuntimeProcesses {
  /** The engine's storage, from the application's persistence. */
  static storeFor(host: ProcessHost): unknown {
    const env = host.environment;
    const table = env.PROCESS_TABLE || undefined;
    if ((env.PROCESS_STORE ?? "").toLowerCase() === "memory") return new MemoryDocumentStore();
    if (env.PROCESS_DATABASE_URL) return new PostgresDocumentStore({ connectionString: env.PROCESS_DATABASE_URL, table });
    if (host.persistence === "postgres") {
      if (env.DATABASE_URL) return new PostgresDocumentStore({ connectionString: env.DATABASE_URL, table });
      return new PostgresDocumentStore({ table, connection: { host: env.DB_HOST || "127.0.0.1", port: Number(env.DB_PORT || 5432), database: env.DB_NAME, user: env.DB_USER, password: env.DB_PASSWORD } });
    }
    return new FileDocumentStore(path.join(path.dirname(host.folders.dataFile), "process-engine.json"));
  }

  static async create(host: ProcessHost): Promise<BpmnProcessEngine> {
    const env = host.environment;
    const api = new HttpApplicationApi({ baseUrl: () => host.apiUrl(), credentials: { headers: host.headers } });
    const processTypes = new Map<string, string>();
    return BpmnProcessEngine.create({
      api, store: RuntimeProcesses.storeFor(host), serverId: host.serverId,
      workItemTypes: {
        process: async (key) => {
          if (!processTypes.has(key)) processTypes.set(key, (await api.processTypeOf(key)) ?? env.PROCESS_WORK_ITEM_TYPE ?? "Process");
          return processTypes.get(key)!;
        },
        task: () => env.PROCESS_TASK_TYPE ?? "Task",
      },
      assignmentTypes: { responsible: env.PROCESS_RESPONSIBLE_TYPE, candidate: env.PROCESS_CANDIDATE_TYPE },
      syncInterval: env.PROCESS_SYNC_SECONDS ? Number(env.PROCESS_SYNC_SECONDS) * 1000 : undefined,
      log: host.log,
    });
  }
}

/** The runtime's entry point (process/ProcessHost.ts in @ai-mde/runtime). */
export const createProcessEngine = (host: ProcessHost) => RuntimeProcesses.create(host);
