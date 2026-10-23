// The runtime's ProcessEngine port, carried out by BPMN Server (vendor/bpmn-server). The engine is
// embedded; the application owns everything a person sees (work items, assignments, links) and is
// reached only through its API (ApplicationApi); the engine's own state (instances, definitions,
// locks, timers) is in the store the adapter is given, the application's database.
//
//   start     creates the process work item (or uses the one given) with its business references as
//             named links, then starts the instance on it, at the version asked for or the latest; the
//             instance's id is its work item's (a work item runs one process);
//             with an idempotency key, a repeat answers the instance the first start made
//   get       the instance as the port names it
//   cancel    terminates the instance (kept, never deleted); its open task work items and its own
//             work item are cancelled by the task sync
//   message   to the one waiting instance its correlation names (business references by name, or
//             instanceId / workItemId; several is ambiguous, refused), else a start event's new one
//   signal    to every instance waiting for it (or one, `scope`: an instance id)
//   deploy    a new immutable revision (ProcessDefinitions)
//   completeTask  past the user task a completed work item stands for; a repeat, or a work item
//             that is no process task, answers `advanced: false`
//
// Authorization: the port is called by code that has already decided the caller may (a route, a
// consumer of the application's own events); the caller is recorded (who started an instance, who
// completed a task) and passed to the engine as its user. Version pinning: an instance runs the
// source it was started with. Not supported, refused: a start with a version that is not deployed.
import { BPMNServer, Configuration, ModelsDatastoreDB, DataStore, NoCacheManager, ScriptHandler, Logger, MemoryDocumentStore, ItemNotWaitingError } from "@ai-mde/bpmn-server";
import type { ProcessEngine, ProcessStart, ProcessCaller, ProcessInstance, ProcessMessage, ProcessSignal, ProcessDefinition, ProcessTaskCompletion, ProcessTaskCompleted } from "@ai-mde/runtime";
import type { ApplicationApi } from "./ApplicationApi.ts";
import { WorkItemTransition } from "./ApplicationApi.ts";
import { ProcessAppDelegate } from "./ProcessAppDelegate.ts";
import { ProcessDefinitions } from "./ProcessDefinitions.ts";
import { ProcessRecord, MARK } from "./ProcessRecord.ts";
import type { ProcessMark } from "./ProcessRecord.ts";
import { ServiceTasks } from "./ServiceTasks.ts";
import { ApplicationEvents } from "./ApplicationEvents.ts";
import { TaskSync } from "./TaskSync.ts";
import type { WorkItemTypes, AssignmentTypes } from "./TaskSync.ts";
import { notFoundError, conflictError } from "./ProcessErrors.ts";

export type BpmnProcessEngineOptions = {
  /** The application, as the engine reaches it. */
  api: ApplicationApi;
  /** The engine's storage (an IDocumentStore: PostgresDocumentStore on the application's database, a MongoDB, or in memory). */
  store?: any;
  /** The logical database within the store (MongoDB's database name). */
  database?: string;
  /** Work item types for processes and their tasks; default `Process` and `Task`. */
  workItemTypes?: Partial<WorkItemTypes>;
  /** Assignment types; default `Responsible` and `Candidate`. */
  assignmentTypes?: Partial<AssignmentTypes>;
  /** This server's identity as a lock owner. */
  serverId?: string;
  /** Milliseconds between task-sync runs and timer re-reads (default 30000 and 60000; 0: only after engine calls). */
  syncInterval?: number;
  timerPollInterval?: number;
  locks?: { retryDelay?: number; maxTries?: number; staleAfter?: number };
  log?: { warn(m: string): void; error?(m: string): void; debug?(m: string): void };
};

export class BpmnProcessEngine implements ProcessEngine {
  readonly server: any;
  /** The deployed revisions, by key and version. */
  readonly revisions: ProcessDefinitions;
  readonly tasks: TaskSync;
  readonly #api: ApplicationApi;
  readonly #types: WorkItemTypes;

  private constructor(server: any, api: ApplicationApi, tasks: TaskSync, types: WorkItemTypes) {
    this.server = server;
    this.#api = api;
    this.tasks = tasks;
    this.#types = types;
    this.revisions = new ProcessDefinitions(server);
  }

  /** Builds the embedded engine on `store`, installs its indexes, starts its timers and the task sync. */
  static async create(options: BpmnProcessEngineOptions): Promise<BpmnProcessEngine> {
    const store = options.store ?? new MemoryDocumentStore();
    const log = options.log ?? { warn: (m: string) => console.warn(m) };
    const logger = new Logger({ toConsole: false, callback: (message: string, type: string) => { if (type === "error") log.warn(`bpmn: ${message}`); } } as any);
    const services = new ServiceTasks(options.api);
    const events = new ApplicationEvents(options.api);
    const configuration = new Configuration({
      timers: { pollInterval: options.timerPollInterval ?? 60_000 },
      database: { MongoDB: { db_url: "", db: options.database ?? "bpmn" } },
      logger, serverId: options.serverId, locks: options.locks,
      documentStore: () => store,
      definitions: (s: unknown) => new ModelsDatastoreDB(s as any),
      dataStore: (s: unknown) => new DataStore(s as any),
      appDelegate: (s: unknown) => new ProcessAppDelegate(s, services, events),
      scriptHandler: () => new ScriptHandler(),
      cacheManager: (s: unknown) => new NoCacheManager(s as any),
    });
    // The indexes first: the timers' recovery locks and claims through them.
    const server = new BPMNServer(configuration, logger, { cron: false });
    await server.ready;
    await server.dataStore.install();
    await server.definitions.install();
    const types: WorkItemTypes = {
      process: options.workItemTypes?.process ?? (() => "Process"),
      task: options.workItemTypes?.task ?? (() => "Task"),
    };
    const tasks = new TaskSync({
      server, api: options.api, types, log,
      assignments: { responsible: options.assignmentTypes?.responsible ?? "Responsible", candidate: options.assignmentTypes?.candidate ?? "Candidate" },
      interval: options.syncInterval ?? 30_000,
    });
    await tasks.install();
    const engine = new BpmnProcessEngine(server, options.api, tasks, types);
    // A timer that fires is an engine call no port method made: the sync follows it.
    server.onLifecycle({ onEvent: (e: { type: string }) => { if (e.type === "process.wait" || e.type === "process.end" || e.type === "wait") setImmediate(() => void tasks.kick()); } });
    await server.cron.start();
    tasks.start();
    return engine;
  }

  async start(request: ProcessStart, caller: ProcessCaller): Promise<ProcessInstance> {
    const definition = await this.revisions.resolve(request.processKey, request.definitionVersion);
    const key = caller.idempotencyKey;
    if (!key) return this.#start(request, caller, definition);
    const locker = this.server.locker;
    await locker.lock("start:" + key);
    try {
      const [existing] = await this.server.dataStore.findInstances({ [`data.${MARK}.idempotencyKey`]: key, [`data.${MARK}.processKey`]: request.processKey }, { projection: { id: 1, status: 1, data: 1 } });
      if (existing) return ProcessRecord.view(existing);
      return await this.#start(request, caller, definition);
    }
    finally {
      await locker.release("start:" + key);
    }
  }

  async #start(request: ProcessStart, caller: ProcessCaller, definition: { model: string; version: string; title: string }): Promise<ProcessInstance> {
    const created = !request.workItemId;
    const workItemId = request.workItemId ?? ProcessRecord.workItemIdFor(caller.idempotencyKey);
    const mark: ProcessMark = {
      processKey: request.processKey, definitionVersion: definition.version, workItemId,
      businessRefs: request.businessRefs ?? {}, startedBy: caller.principalId,
      ...(caller.correlationId ? { correlationId: caller.correlationId } : {}),
      ...(caller.idempotencyKey ? { idempotencyKey: caller.idempotencyKey } : {}),
    };
    // The instance is its work item: the same id, both ways (as each task's work item is its item's).
    const [ran] = await this.server.dataStore.findInstances({ id: workItemId }, { projection: { id: 1, name: 1 } });
    if (ran) throw conflictError(`Work item ${workItemId} already runs (or ran) a process: start this one on another work item`);
    if (created) await this.#api.createWorkItem({ id: workItemId, type: await this.#types.process(request.processKey), title: definition.title, process: `${request.processKey}@${definition.version}` });
    for (const [name, ref] of Object.entries(mark.businessRefs)) await this.#api.link(workItemId, name, ref);
    let execution;
    try {
      execution = await this.server.engine.start(definition.model, { ...(request.input ?? {}), [MARK]: mark }, null, caller.principalId, { instanceId: workItemId });
    }
    catch (error) {
      // Nothing runs on it: the work item made for it is cancelled (best effort; it says the start failed).
      if (created) await this.#api.transitionWorkItem(workItemId, WorkItemTransition.Cancel).catch(() => undefined);
      throw error;
    }
    await this.tasks.kick();
    return ProcessRecord.view(execution.instance);
  }

  async get(instanceId: string, _caller: ProcessCaller): Promise<ProcessInstance | undefined> {
    const [instance] = await this.server.dataStore.findInstances({ id: instanceId }, { projection: { id: 1, status: 1, data: 1 } });
    return instance ? ProcessRecord.view(instance) : undefined;
  }

  async cancel(instanceId: string, caller: ProcessCaller): Promise<void> {
    if (!(await this.get(instanceId, caller))) throw notFoundError(`No process instance ${instanceId}`);
    await this.server.engine.cancel({ id: instanceId }, caller.principalId, { correlationId: caller.correlationId });
    await this.tasks.kick();
  }

  /**
   * A message has one receiver (a signal is the broadcast): the instance its correlation names, waiting
   * for it; a correlation that names several waiting instances is ambiguous, and refused. With none
   * waiting, a definition whose start event it is starts one. The instance reached, or none.
   */
  async message(request: ProcessMessage, _caller: ProcessCaller): Promise<string[]> {
    const query = this.#correlate(request.correlation);
    const waiting = new Set((await this.server.engine.waitingFor("messageId", request.messageKey, query)).map((i: any) => i.instanceId));
    if (waiting.size > 1) throw conflictError(`${request.messageKey} correlates ${waiting.size} waiting instances: a message has one receiver; correlate it by what names one`);
    const execution = await this.server.engine.throwMessage(request.messageKey, request.payload ?? {}, query);
    if (!execution) return [];
    await this.tasks.kick();
    return [execution.id];
  }

  async signal(request: ProcessSignal, _caller: ProcessCaller): Promise<void> {
    await this.server.engine.throwSignal(request.signalKey, request.payload ?? {}, request.scope ? { id: request.scope } : {});
    await this.tasks.kick();
  }

  async deploy(definition: ProcessDefinition, caller: ProcessCaller): Promise<void> {
    await this.revisions.deploy(definition.processKey, definition.version, definition.bpmnXml, caller.principalId);
  }

  async completeTask(request: ProcessTaskCompletion, caller: ProcessCaller): Promise<ProcessTaskCompleted> {
    const [item] = await this.server.dataStore.findItems({ "items.id": request.taskId });
    if (!item || !ProcessRecord.markOf(item.instanceData)) return { advanced: false };
    if (item.status !== "wait") return { advanced: false, instanceId: item.instanceId };
    try {
      await this.server.engine.invoke({ "items.id": request.taskId }, request.output ?? {}, caller.principalId);
    }
    catch (error) {
      // Completed meanwhile (another delivery of the same completion): the same outcome.
      if (error instanceof ItemNotWaitingError) return { advanced: false, instanceId: item.instanceId };
      throw error;
    }
    await this.tasks.kick();
    return { advanced: true, instanceId: item.instanceId };
  }

  /** The deployed processes, each with its versions and the latest. */
  async definitions() {
    return this.revisions.list();
  }

  /** Stops the task sync and the engine (its timers, its running calls, its connections). */
  async close(): Promise<void> {
    await this.tasks.stop();
    await this.server.shutdown();
  }

  /** A message's correlation as an instance query: business references by name, or the instance or its work item. */
  #correlate(correlation: Record<string, string> = {}): Record<string, unknown> {
    const query: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(correlation)) {
      if (name === "instanceId") query.id = value;
      else if (name === "workItemId") query[`data.${MARK}.workItemId`] = value;
      else query[`data.${MARK}.businessRefs.${name}.id`] = value;
    }
    return query;
  }
}
