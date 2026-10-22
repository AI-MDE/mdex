// The processes' routes (docs/Process_Management_Architecture.md §4), over the application's process
// engine (Component.ProcessEngine), through its port. A process runs on a work item, so who may act
// on it is who may act on that work item, as the design's Authorization grants:
//
//   GET    /processes/definitions                         the deployed processes and their versions (signed in)
//   POST   /processes/definitions  { processKey, version, bpmnXml }        deploy a revision (the administrator)
//   POST   /processes/instances    { processKey, definitionVersion?, workItemId?, businessRefs?, input? }
//                                                         start one (who may create the work item); Idempotency-Key: a repeat answers the first
//   GET    /processes/instances/<id>                      one (who may read its work item)
//   POST   /processes/instances/<id>/cancel               cancel it (who may cancel its work item)
//   POST   /processes/messages     { messageKey, correlation, payload? }   the instances reached (the administrator)
//   POST   /processes/signals      { signalKey, payload?, scope? }          (the administrator)
//
// The tasks are not here: they are the work items' own routes (`/work`, `/api/WorkItem/complete`).
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Engine } from "../engine/Engine.ts";
import type { Caller } from "../engine/Caller.ts";
import { principalOf } from "../engine/Caller.ts";
import { forbidden, notFound, invalid } from "../engine/errors.ts";
import type { ProcessEngine, ProcessCaller } from "../process/ProcessEngine.ts";
import { WorkItemsSettings } from "../work/WorkItemsSettings.ts";
import { WorkItemsConcept } from "../work/WorkItemsConcept.ts";

type Body = Record<string, unknown>;
type Send = (res: ServerResponse, status: number, value?: unknown) => void;

export class ProcessRoutes {
  readonly #engine: Engine;
  readonly #processes: () => Promise<ProcessEngine>;
  readonly #adminRole?: string;
  readonly #send: Send;
  readonly #readBody: (req: IncomingMessage) => Promise<Body>;
  readonly #workItem?: string;

  constructor({ engine, processes, adminRole, send, readBody }: { engine: Engine; processes: () => Promise<ProcessEngine>; adminRole?: string; send: Send; readBody: (req: IncomingMessage) => Promise<Body> }) {
    this.#engine = engine;
    this.#processes = processes;
    this.#adminRole = adminRole;
    this.#send = send;
    this.#readBody = readBody;
    this.#workItem = new WorkItemsSettings(engine.entities).entityOf(WorkItemsConcept.WorkItem) ?? undefined;
  }

  /** Answers a /processes request; false for any other path. */
  async handle(req: IncomingMessage, res: ServerResponse, segments: string[], callerOf: () => Promise<Caller>): Promise<boolean> {
    if (segments[0] !== "processes") return false;
    const [, kind, id, action] = segments;
    const method = req.method;
    const caller = await callerOf();
    const engine = await this.#processes();
    const as = this.#as(caller, req);

    if (kind === "definitions" && !id) {
      if (method === "GET") { this.#send(res, 200, engine.definitions ? await engine.definitions() : []); return true; }
      if (method === "POST") {
        this.#assertAdmin(caller, "deploy a process");
        const body = await this.#readBody(req);
        for (const k of ["processKey", "version", "bpmnXml"]) if (typeof body[k] !== "string" || !body[k]) throw invalid(`${k} is required`);
        await engine.deploy({ processKey: String(body.processKey), version: String(body.version), bpmnXml: String(body.bpmnXml) }, as);
        this.#send(res, 201, { processKey: body.processKey, version: body.version });
        return true;
      }
    }
    if (kind === "instances") {
      if (!id && method === "POST") {
        const body = await this.#readBody(req);
        if (typeof body.processKey !== "string" || !body.processKey) throw invalid("processKey is required");
        this.#assertMay(caller, "create");
        const started = await engine.start({
          processKey: body.processKey,
          ...(typeof body.definitionVersion === "string" ? { definitionVersion: body.definitionVersion } : {}),
          ...(typeof body.workItemId === "string" ? { workItemId: body.workItemId } : {}),
          ...(body.businessRefs && typeof body.businessRefs === "object" ? { businessRefs: body.businessRefs as never } : {}),
          ...(body.input && typeof body.input === "object" ? { input: body.input as Body } : {}),
        }, as);
        this.#send(res, 201, started);
        return true;
      }
      if (id && !action && method === "GET") {
        const instance = await this.#instance(engine, id, as);
        await this.#assertMayOnWorkItem(caller, "get", instance.workItemId);
        this.#send(res, 200, instance);
        return true;
      }
      if (id && action === "cancel" && method === "POST") {
        const instance = await this.#instance(engine, id, as);
        await this.#assertMayOnWorkItem(caller, "cancel", instance.workItemId);
        await engine.cancel(id, as);
        this.#send(res, 200, await engine.get(id, as));
        return true;
      }
    }
    if (kind === "messages" && !id && method === "POST") {
      this.#assertAdmin(caller, "send a process message");
      const body = await this.#readBody(req);
      if (typeof body.messageKey !== "string" || !body.messageKey) throw invalid("messageKey is required");
      const reached = await engine.message({ messageKey: body.messageKey, correlation: (body.correlation ?? {}) as Record<string, string>, payload: (body.payload ?? {}) as Body }, as);
      this.#send(res, 200, { instances: reached });
      return true;
    }
    if (kind === "signals" && !id && method === "POST") {
      this.#assertAdmin(caller, "send a process signal");
      const body = await this.#readBody(req);
      if (typeof body.signalKey !== "string" || !body.signalKey) throw invalid("signalKey is required");
      await engine.signal({ signalKey: body.signalKey, payload: (body.payload ?? {}) as Body, ...(typeof body.scope === "string" ? { scope: body.scope } : {}) }, as);
      this.#send(res, 200, { signalled: body.signalKey });
      return true;
    }
    this.#send(res, 404, { error: "Not found" });
    return true;
  }

  /** The port's caller: the principal, the request's correlation and its Idempotency-Key. */
  #as(caller: Caller, req: IncomingMessage): ProcessCaller {
    const key = String(req.headers["idempotency-key"] ?? "").trim();
    const correlation = String(req.headers["x-correlation-id"] ?? "").trim();
    return { principalId: principalOf(caller).id, ...(key ? { idempotencyKey: `${principalOf(caller).id}:${key}` } : {}), ...(correlation ? { correlationId: correlation } : {}) };
  }

  async #instance(engine: ProcessEngine, id: string, as: ProcessCaller) {
    const instance = await engine.get(id, as);
    if (!instance) throw notFound(`No process instance ${id}`);
    return instance;
  }

  #isAdmin(caller: Caller) {
    const roles = principalOf(caller).roles.map((r) => r.toLowerCase());
    return !!caller.bypass || (!!this.#adminRole && roles.includes(this.#adminRole.toLowerCase()));
  }

  #assertAdmin(caller: Caller, what: string) {
    if (!this.#isAdmin(caller)) throw forbidden(`Only the administrator may ${what}`);
  }

  /** The caller may `operation` work items (a process's own one), or is the administrator. */
  #assertMay(caller: Caller, operation: string) {
    if (this.#isAdmin(caller)) return;
    if (!this.#workItem || !this.#engine.allowsAs(caller, this.#workItem, operation)) throw forbidden(`Not allowed: ${this.#workItem ?? "WorkItem"}.${operation}`);
  }

  async #assertMayOnWorkItem(caller: Caller, operation: string, workItemId: string) {
    if (this.#isAdmin(caller)) return;
    const record = this.#workItem && workItemId ? await this.#engine.readOne(this.#workItem, workItemId) : undefined;
    if (!record || !this.#engine.allowsAs(caller, this.#workItem!, operation, record)) throw forbidden(`Not allowed: ${this.#workItem ?? "WorkItem"}.${operation}`);
  }
}
