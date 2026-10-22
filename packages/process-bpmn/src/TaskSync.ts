// The engine's state, made the application's work (docs/case-work.md, Process): each user task that
// waits is a child work item of its process's work item, with its assignments; a task that ends
// other than by its work item's completion (cancelled, interrupted) cancels its work item; a process
// that ends completes its work item, one cancelled cancels it; a throw the delegate marked for the
// application (ProcessAppDelegate) is reported to it as a business event, about the process's
// business reference of the event's subject.
//
// The source of truth is the engine's saved state, read again on every run: a run kicked after each
// engine call, and one every `interval`. So nothing is lost when a call to the application fails or
// a server stops: the next run does what is still to do. Each step is claimed first (one server does
// it), done through the application's API, and then recorded as delivered; a repeat finds it done
// (the work item's id is the task's) and records it. Delivery is at least once, its effect once.
import type { ApplicationApi, Assignee } from "./ApplicationApi.ts";
import { WorkItemTransition } from "./ApplicationApi.ts";
import { ProcessRecord } from "./ProcessRecord.ts";
import { OUTBOUND } from "./ProcessAppDelegate.ts";

const DELIVERIES = "mde_process_deliveries";
const USER_TASK = "bpmn:UserTask";
const ENDED = ["end", "terminated", "cancelled", "discard"];

export type WorkItemTypes = {
  /** The work item type of a process's own work item. */
  process: (processKey: string) => string | Promise<string>;
  /** The work item type of its user tasks. */
  task: (processKey: string, elementId: string) => string | Promise<string>;
};
export type AssignmentTypes = { responsible: string; candidate: string };

type Log = { warn(message: string): void; error?(message: string): void };

export class TaskSync {
  readonly #server: any;
  readonly #api: ApplicationApi;
  readonly #types: WorkItemTypes;
  readonly #assignments: AssignmentTypes;
  readonly #log: Log;
  readonly #interval: number;
  #timer: ReturnType<typeof setInterval> | null = null;
  #running: Promise<void> | null = null;
  #again = false;
  #stopped = false;

  constructor({ server, api, types, assignments, log, interval = 30_000 }: { server: any; api: ApplicationApi; types: WorkItemTypes; assignments: AssignmentTypes; log: Log; interval?: number }) {
    this.#server = server;
    this.#api = api;
    this.#types = types;
    this.#assignments = assignments;
    this.#log = log;
    this.#interval = interval;
  }

  get #store() { return this.#server.documentStore ?? this.#server.dataStore.db; }
  get #database(): string { return this.#server.dataStore.dbConfiguration?.db ?? "bpmn"; }

  async install() { await this.#store.createIndex(this.#database, DELIVERIES, { id: 1 }, { unique: true }); }

  start() {
    this.#stopped = false;
    if (this.#interval > 0 && !this.#timer) { this.#timer = setInterval(() => this.kick(), this.#interval); this.#timer.unref?.(); }
    this.kick();
  }

  /** Stops the periodic runs and waits for one in progress. */
  async stop() {
    this.#stopped = true;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    await this.#running?.catch(() => undefined);
  }

  /** Runs soon; a kick during a run runs once more after it. Resolves when that run is over. */
  kick(): Promise<void> {
    if (this.#stopped) return Promise.resolve();
    if (this.#running) { this.#again = true; return this.#running; }
    this.#running = (async () => {
      try {
        do { this.#again = false; await this.run(); } while (this.#again && !this.#stopped);
      }
      catch (error) { this.#log.warn(`process task sync: ${(error as Error)?.message ?? error}; tried again on the next run`); }
      finally { this.#running = null; }
    })();
    return this.#running;
  }

  /** One pass over the engine's state. */
  async run(): Promise<void> {
    const ds = this.#server.dataStore;
    for (const item of await ds.findItems({ "items.type": USER_TASK, "items.status": "wait" })) await this.#opened(item);
    for (const item of await ds.findItems({ "items.type": USER_TASK, "items.status": { $in: ENDED } })) await this.#ended(item);
    for (const item of await ds.findItems({ [`items.statusDetails.${OUTBOUND}.type`]: { $exists: true } })) await this.#thrown(item);
    for (const instance of await ds.findInstances({ status: { $in: ["end", "terminated"] } }, { projection: { id: 1, status: 1, data: 1 } })) await this.#finished(instance);
  }

  /** A throw for the application: reported, once (the Idempotency-Key names the throw), about the process's reference of the event's subject. */
  async #thrown(item: any) {
    const mark = ProcessRecord.markOf(item.instanceData);
    const out = item.statusDetails?.[OUTBOUND];
    if (!mark || !out) return;
    await this.#once(`thrown:${item.id}`, async () => {
      const ref = Object.values(mark.businessRefs ?? {}).find((r) => r.entity === out.subject);
      if (!ref) { this.#log.warn(`${out.type}, thrown by ${mark.processKey} (${item.elementId}), is about a ${out.subject}, which the process has no reference to: not reported`); return; }
      if (!this.#api.recordEvent) { this.#log.warn(`${out.type}: the application API reports no events: not reported`); return; }
      const key = `${item.instanceId}:${item.id}`;
      await this.#api.recordEvent({ type: out.type, version: out.version, subject: { entity: ref.entity, id: ref.id }, data: out.data ?? {}, correlationId: mark.correlationId ?? item.instanceId, causationId: key }, { idempotencyKey: key });
    });
  }

  /** A waiting task: its work item, under its process's, with its assignments. */
  async #opened(item: any) {
    const mark = ProcessRecord.markOf(item.instanceData);
    if (!mark) return;
    await this.#once(`task:${item.id}:opened`, async () => {
      await this.#api.createWorkItem({
        id: item.id, type: await this.#types.task(mark.processKey, item.elementId), title: item.name || item.elementId,
        parent: mark.workItemId, process: `${mark.processKey}@${mark.definitionVersion}`, element: item.elementId,
        input: ProcessRecord.businessData(item.instanceData),
      });
      for (const [type, assignee] of this.#assigneesOf(item)) await this.#api.assign(item.id, type, assignee);
    });
  }

  /** A task that ended: its work item, still open, ended without being completed (cancelled, interrupted): cancelled. */
  async #ended(item: any) {
    if (!ProcessRecord.markOf(item.instanceData) || !(await this.#delivered(`task:${item.id}:opened`))) return;
    await this.#once(`task:${item.id}:closed`, async () => { await this.#api.transitionWorkItem(item.id, WorkItemTransition.Cancel); });
  }

  /** A finished process: its work item completed, or cancelled with it. */
  async #finished(instance: any) {
    const mark = ProcessRecord.markOf(instance.data);
    if (!mark?.workItemId) return;
    const transition = instance.status === "end" ? WorkItemTransition.Complete : WorkItemTransition.Cancel;
    await this.#once(`process:${instance.id}:${instance.status}`, async () => { await this.#api.transitionWorkItem(mark.workItemId, transition); });
  }

  #assigneesOf(item: any): [string, Assignee][] {
    const list = (v: unknown): string[] => v == null || v === "" ? [] : (Array.isArray(v) ? v : String(v).split(",")).map((s) => String(s).trim()).filter(Boolean);
    return [
      ...list(item.assignee).map((id): [string, Assignee] => [this.#assignments.responsible, { kind: "user", id }]),
      ...list(item.candidateUsers).map((id): [string, Assignee] => [this.#assignments.candidate, { kind: "user", id }]),
      ...list(item.candidateGroups).map((id): [string, Assignee] => [this.#assignments.candidate, { kind: "role", id }]),
    ];
  }

  /** Does `step` once: unless delivered, claimed by this server, done, recorded; a failure releases the claim, for the next run. */
  async #once(key: string, step: () => Promise<void>) {
    if (await this.#delivered(key)) return;
    const locker = this.#server.locker;
    if (!(await locker.claim("sync:" + key))) return;
    try {
      await step();
      await this.#store.insert(this.#database, DELIVERIES, [{ id: key, at: new Date().toISOString(), by: locker.owner }]);
    }
    catch (error) {
      if ((error as { code?: number })?.code === 11000) return;   // recorded meanwhile: done
      await locker.delete?.({ id: "claim:sync:" + key });
      throw error;
    }
  }

  async #delivered(key: string): Promise<boolean> {
    return (await this.#store.find(this.#database, DELIVERIES, { id: key }, { id: 1 })).length > 0;
  }
}
