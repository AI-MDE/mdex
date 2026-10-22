// The runtime's HTTP API: a thin layer over the engine (../engine/Engine.ts). It reads the request,
// asks who the caller is (../auth/RuntimeAuth.ts: the principal, the development bypass), calls one
// engine function, and answers with its result or its refusal's status. Every rule lives in the
// engine; nothing here decides.
//
//   /auth/…                                         login, logout, me, the users (@ai-mde/auth)
//   GET    /model, /use-cases, /capabilities         the model
//   GET    /api/<Entity>[?attr=value]                records, each with _labels for its references
//   GET    /api/<Entity>/<id>                        one record, with _labels
//   POST   /api/<Entity>                             create
//   PATCH  /api/<Entity>/<id>                        update
//   DELETE /api/<Entity>/<id>                        delete
//   POST   /api/<Entity>/<operation>  { id, ... }    run an operation (a transition, a custom one)
// One API for every client: an application's pages and the Workbench alike.
//   GET    /history/<Entity>/<id>                    a record's changes
//   POST   /use-cases/<name>/run                     run a use case's steps, as one transaction
//   /events/…, GET /history/<Entity>/<id>/events     the business events (./EventRoutes.ts)
//   GET    /work[?type=&assignmentType=]             the caller's work: active assignments (work-items)
//   GET    /help/route?path=…, /help/page/<id>        online help: the user guide's section, and the design's facts (./RuntimeHelp.ts)
//   /processes/…                                    the processes, when the application has a process engine (./ProcessRoutes.ts)
//   POST   /api/business-events  { type, version?, subject, data?, correlationId?, causationId? }
//                                                   an event another system or the process engine reports (declared source: external),
//                                                   with an Idempotency-Key; by whom the application lets report (the administrator, the engine)
// A change sent with an Idempotency-Key is made once: a repeat gets the first answer (./IdempotentRequests.ts).
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Engine } from "../engine/Engine.ts";
import type { Caller } from "../engine/Caller.ts";
import { RuntimeError } from "../engine/errors.ts";
import { RuntimeAuth } from "../auth/RuntimeAuth.ts";
import { withCorrelationId, logLine } from "../services/logging.js";
import { EventRoutes } from "./EventRoutes.ts";
import { MyWork } from "../work/MyWork.ts";
import type { BusinessEvents } from "../events/BusinessEvents.ts";
import type { RuntimeHelp } from "./RuntimeHelp.ts";
import { ProcessRoutes } from "./ProcessRoutes.ts";
import { IdempotentRequests } from "./IdempotentRequests.ts";
import type { ProcessEngine } from "../process/ProcessEngine.ts";
import { principalOf } from "../engine/Caller.ts";

export const MAX_BODY_BYTES = 1024 * 1024;

type Body = Record<string, unknown>;
type Ctx = {
  engine: Engine;
  entityFromPath(segment: string): string | undefined;
  modelObject(): unknown;
  capabilities?: () => unknown;
  /** The business events; none: the design declares none, and there are no /events routes. */
  events?: BusinessEvents;
  /** Online help (the user guide beside the page); none: no help routes. */
  help?: RuntimeHelp;
  /** Who may report an external event (POST /api/business-events); none: the bypass alone. */
  mayReportEvents?: (caller: Caller) => boolean;
  /** The application's process engine; none: no /processes routes. */
  processes?: { engine: () => Promise<ProcessEngine>; available: () => boolean; adminRole?: string };
  /** Who is calling; none: the caller names its role (AUTH_MODE=none), as an embedding Workbench serves it. */
  auth?: RuntimeAuth;
  accessLogFile?: string;
  /** The runtime's own log, written whether or not the Workbench's access log is on; its lines go there alone. */
  runtimeLogFile?: string;
  runtimeLogLevel?: string;
};
type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean | void>;

class HttpRefusal extends RuntimeError {}

function send(res: ServerResponse, status: number, value?: unknown) {
  res.statusCode = status;
  if (status === 204) { res.end(); return; }
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(value));
}

/**
 * Whether a request with a body says it is JSON. Only then is the body read: a page on another site
 * can send a form or `text/plain` without asking first (no CORS preflight), but not
 * `application/json`, so a change cannot be forged from another site's form.
 */
export function isJson(req: IncomingMessage) {
  const hasBody = Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
  return !hasBody || /^application\/([\w.+-]*\+)?json\b/i.test(String(req.headers["content-type"] ?? ""));
}

export function readBody(req: IncomingMessage, limit = MAX_BODY_BYTES): Promise<Body> {
  return new Promise((resolve, reject) => {
    if (!isJson(req)) { req.resume(); reject(new HttpRefusal(415, "Send the request body as JSON (Content-Type: application/json)")); return; }
    if (Number(req.headers["content-length"]) > limit) { req.resume(); reject(new HttpRefusal(413, "Request body is too large")); return; }
    const chunks: Buffer[] = [];
    let size = 0, failed = false;
    req.on("data", (chunk: Buffer) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) { failed = true; req.resume(); reject(new HttpRefusal(413, "Request body is too large")); return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (failed) return;
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        const parsed: unknown = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
        resolve(parsed as Body);
      } catch { reject(new HttpRefusal(400, "The request body is not a JSON object")); }
    });
    req.on("error", () => { if (!failed) { failed = true; reject(new HttpRefusal(400, "The request body could not be read")); } });
  });
}

/** A path segment, decoded; a malformed escape (`%E0%A4%A`) is the caller's mistake, 400, not a fault. */
const decode = (segment: string | undefined) => {
  if (segment === undefined) return undefined;
  try { return decodeURIComponent(segment); } catch { throw new HttpRefusal(400, "The path is not correctly encoded"); }
};

/**
 * The runtime's request handler. `designRoutes`, when given, is tried first: the Workbench's own
 * routes, composed in without the runtime depending on the Workbench.
 */
export function createRoutes(ctx: Ctx, designRoutes?: Handler) {
  const { engine, entityFromPath, modelObject, capabilities = () => [], auth = RuntimeAuth.none() } = ctx;

  // The caller, from the request; a request about records with no one logged in is refused.
  const callerOf = async (req: IncomingMessage): Promise<Caller> => {
    const caller = await auth.callerOf(req);
    if (!caller) throw new HttpRefusal(401, "Log in to continue.");
    return caller;
  };

  const entityOr404 = (segment: string | undefined) => {
    const name = segment ? entityFromPath(segment) : undefined; // entityFromPath decodes it
    if (segment) decode(segment);
    if (!name) throw new HttpRefusal(404, "Unknown entity");
    return name;
  };
  // A list's filters are the query parameters naming one of the entity's attributes (?client=c1);
  // any other (the Workbench's ?folder=, naming the project) is not a filter.
  const filtersFor = (name: string, url: URL) => {
    const attributes = engine.entities.get(name)?.attributes || {};
    const filters = Object.fromEntries([...url.searchParams].filter(([key]) => Object.hasOwn(attributes, key)));
    return Object.keys(filters).length ? filters : undefined;
  };
  // Labels only of the references the caller may read; one answer reads each target once.
  const withLabels = async (name: string, record: Body, caller: Caller, seen?: Map<string, string | null>) => ({ ...record, _labels: await engine.labels(name, record, caller, seen) });

  const myWork = new MyWork(engine);
  const eventRoutes = ctx.events ? new EventRoutes({ events: ctx.events, engine, send, entityOf: entityOr404 }) : undefined;
  const processRoutes = ctx.processes ? new ProcessRoutes({ engine, processes: ctx.processes.engine, adminRole: ctx.processes.adminRole, send, readBody: (req) => readBody(req) }) : undefined;
  const idempotent = new IdempotentRequests(engine.store);

  // The records' routes: create, read, update, delete, and operations. A read gives each record its
  // references' display labels (`_labels`), for a client that shows them; one that does not ignores them.
  async function crud(req: IncomingMessage, res: ServerResponse, url: URL, segments: string[]) {
    const [, entitySegment, idSegment, extra] = segments;
    if (extra !== undefined) return send(res, 404, { error: "Not found" });
    const name = entityOr404(entitySegment), id = decode(idSegment), caller = await callerOf(req);
    switch (req.method) {
      case "GET": {
        if (id === undefined) {
          const rows = await engine.list(name, filtersFor(name, url), caller);
          const seen = new Map<string, string | null>();
          const labelled = [];
          for (const r of rows) labelled.push(await withLabels(name, r, caller, seen));
          return send(res, 200, labelled);
        }
        const record = await engine.get(name, id, caller);
        return send(res, 200, await withLabels(name, record, caller));
      }
      case "POST":
        if (id !== undefined) {
          // POST /api/<Entity>/<operation>: run an operation, its record named by the body's id.
          const args = await readBody(req);
          return send(res, 200, await engine.run(name, id, args, caller));
        }
        return send(res, 201, await engine.create(name, await readBody(req), caller));
      case "PATCH":
        if (id === undefined) break;
        return send(res, 200, await engine.update(name, id, await readBody(req), caller));
      case "DELETE":
        if (id === undefined) break;
        await engine.remove(name, id, caller);
        return send(res, 204);
    }
    return send(res, 405, { error: "Method not allowed" });
  }

  async function route(req: IncomingMessage, res: ServerResponse) {
    if (designRoutes && await designRoutes(req, res)) return;
    if (await auth.handle(req, res)) return;
    if (ctx.help && await ctx.help.handle(req, res)) return;
    const url = new URL(req.url || "/", "http://localhost");
    const segments = url.pathname.split("/").slice(1);
    const get = req.method === "GET";
    // The model is for whoever may use the application: logged in, when there are logins.
    if (get && url.pathname === "/model") { await callerOf(req); return send(res, 200, modelObject()); }
    if (get && url.pathname === "/capabilities") { await callerOf(req); return send(res, 200, capabilities()); }
    if (get && url.pathname === "/use-cases") { await callerOf(req); return send(res, 200, Object.fromEntries(engine.useCases)); }
    if (req.method === "POST" && segments[0] === "use-cases" && segments.length === 3 && segments[2] === "run") {
      return send(res, 200, await engine.runUseCase(decode(segments[1])!, await readBody(req), await callerOf(req)));
    }
    if (get && url.pathname === "/work" && myWork.available) {
      return send(res, 200, await myWork.of(await callerOf(req), { type: url.searchParams.get("type") ?? undefined, assignmentType: url.searchParams.get("assignmentType") ?? undefined }));
    }
    if (eventRoutes && await eventRoutes.handle(req, res, url, segments, () => callerOf(req))) return;
    if (processRoutes && ctx.processes!.available() && await processRoutes.handle(req, res, segments, () => callerOf(req))) return;
    if (get && segments[0] === "history" && segments.length === 3) {
      return send(res, 200, await engine.history(entityOr404(segments[1]), decode(segments[2])!, await callerOf(req)));
    }
    if (req.method === "POST" && segments[0] === "api" && segments[1] === "business-events" && segments.length === 2) {
      if (!ctx.events) throw new HttpRefusal(404, "The design declares no business events");
      if (!String(req.headers["idempotency-key"] ?? "").trim()) throw new HttpRefusal(400, "Report an event with an Idempotency-Key, so a retried post records it once");
      const caller = await callerOf(req);
      if (!caller.bypass && !ctx.mayReportEvents?.(caller)) throw new HttpRefusal(403, "Not allowed to report business events");
      const principal = principalOf(caller);
      return send(res, 201, await ctx.events.recordExternal(await readBody(req) as never, { id: principal.id, name: principal.name }));
    }
    if (segments[0] === "api") return crud(req, res, url, segments);
    return send(res, 404, { error: "Not found" });
  }

  // A refusal answers with its status and reason; anything else is a fault: 500, a generic
  // message, and the details in the log.
  async function handleRequest(req: IncomingMessage, res: ServerResponse) {
    try {
      const caller = req.headers["idempotency-key"] ? await auth.callerOf(req).catch(() => null) : null;
      const key = caller ? IdempotentRequests.keyOf(req, principalOf(caller).id) : null;
      if (key) await idempotent.run(key, req, res, () => route(req, res));
      else await route(req, res);
    }
    catch (error) {
      if (error instanceof RuntimeError) {
        logLine("http", `refused ${error.status} ${error.code}${error.rule ? ` rule=${error.rule}` : ""}: ${error.message}`, "warn");
        return send(res, error.status, { code: error.code, message: error.message, ...(error.rule ? { rule: error.rule } : {}), error: error.message, violations: error.violations });
      }
      logLine("http", `${req.method} ${req.url}: ${(error as Error)?.stack || error}`, "error");
      return send(res, 500, { code: "unexpected", message: "The runtime could not complete this request; the details are in the runtime log.", error: "The runtime could not complete this request; the details are in the runtime log.", violations: [] });
    }
  }

  return async function loggedRequest(req: IncomingMessage, res: ServerResponse) {
    return withCorrelationId(async () => {
      const start = process.hrtime.bigint();
      const requestPath = (req.url || "").split("?")[0];
      const role = String(req.headers["x-role"] || "").trim();
      logLine("http", `→ ${req.method} ${requestPath}${role ? ` role=${role}` : ""}`);
      res.on("finish", () => logLine("http", `← ${req.method} ${requestPath} ${res.statusCode} ${(Number(process.hrtime.bigint() - start) / 1e6).toFixed(1)}ms`));
      return handleRequest(req, res);
    }, ctx.runtimeLogFile || ctx.accessLogFile, ctx.runtimeLogLevel);
  };
}
