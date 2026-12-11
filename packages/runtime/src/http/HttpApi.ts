// The application's HTTP server (docs/runtime-application-architecture.md §12): the routes
// (routes.ts) behind the browser rules (local origins, or MDE_RUNTIME_ORIGINS, with the session
// cookie) and the health check. The runtime serves no files.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Engine } from "../engine/Engine.ts";
import type { LoadedApplication } from "../meta/load.ts";
import type { RuntimeAuth } from "../auth/RuntimeAuth.ts";
import type { Config } from "../app/Config.ts";
import type { BusinessEvents } from "../events/BusinessEvents.ts";
import { RuntimeHelp } from "./RuntimeHelp.ts";
import type { PageServer } from "./PageServer.ts";

/** The runtime's own paths; any other is the application's (its own routes, then its pages). */
const RUNTIME_PATHS = ["/api", "/auth", "/help", "/model", "/meta", "/use-cases", "/capabilities", "/history", "/events", "/work", "/health"];
const isRuntimePath = (pathname: string) => RUNTIME_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));

/** The application's own HTTP routes (`Application.handleRequest`): true when it answered. */
export type AppRoutes = (req: http.IncomingMessage, res: http.ServerResponse) => Promise<boolean>;
import { loadCapabilities } from "../meta/requirements/capability.ts";
import { createRoutes } from "./routes.ts";
import { PageCatalog } from "../meta/PageCatalog.ts";
import { UiDefinition } from "../meta/UiDefinition.ts";
import { MetaApi } from "./MetaApi.ts";
import { RuntimeSchemas, RuntimeSchema } from "../meta/RuntimeSchemas.ts";
import { ModelError, OnModelError } from "../meta/ModelError.ts";
import { OpenApiDocument } from "../meta/OpenApiDocument.ts";
import { WorkflowDefinitions } from "../meta/WorkflowDefinitions.ts";
import { ShareComponent } from "../share/ShareComponent.ts";

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export class HttpApi {
  readonly server: http.Server;
  readonly #config: Config;
  readonly #model: LoadedApplication;
  readonly #authMode: string;
  readonly #handle: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<unknown>;
  /** The application's pages on this port; none: the API alone. */
  readonly pages: PageServer | null;
  readonly #appRoutes?: AppRoutes;

  #ui: UiDefinition | null = null;
  #accessProblems: string[] = [];
  /** The design's faults this start left out (MODEL_ERROR=leave-out), each with what it left out; none: []. */
  get modelErrors(): string[] { return [...(this.#model.designProblems ?? []), ...(this.#ui?.designProblems ?? []), ...this.#accessProblems]; }

  constructor({ config, model, engine, auth, authMode, events, pages = null, appRoutes }: { config: Config; model: LoadedApplication; engine: Engine; auth: RuntimeAuth; authMode: string; events?: BusinessEvents; pages?: PageServer | null; appRoutes?: AppRoutes }) {
    this.#config = config;
    this.pages = pages;
    this.#appRoutes = appRoutes;
    this.#model = model;
    this.#authMode = authMode;
    const { entities } = model;
    const requirementsDir = path.join(config.folders.specs, "requirements");
    // The application's UI definition (runtime schema ui.schema.json), checked now: an invalid one stops the start.
    const ui = UiDefinition.load(config.folders.specs, entities, [...(model.roles?.keys() ?? [])], Object.fromEntries(model.pages ?? new Map()) as never, { onModelError: config.onModelError });
    this.#ui = ui;
    // The access control (specs/design/authorization.json), checked against its runtime schema now, as the UI is.
    const authorizationFile = path.join(config.folders.specs, "design", "authorization.json");
    const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
    // The application's own version, for its API's description: its package.json's, when it has one.
    const appVersion = (() => { try { return String(readJson(path.join(config.project, "package.json")).version ?? "0.0.0"); } catch { return "0.0.0"; } })();
    if (fs.existsSync(authorizationFile)) {
      const problems = RuntimeSchemas.validate(RuntimeSchema.AccessControl, readJson(authorizationFile));
      const said = problems.map((p) => `${authorizationFile}: ${p || "(the access control)"}`);
      if (problems.length && config.onModelError !== OnModelError.LeaveOut) throw new ModelError(said);
      this.#accessProblems = said.map((p) => `${p} [left out: that entry]`);
    }
    // The capability designs, each valid against the capability design schema: the data model and the use cases.
    const designs = () => (model.files ?? []).filter((f) => path.basename(f) === "design.json").map((f) => ({ capability: path.basename(path.dirname(f)), design: readJson(f) }));
    // The workflows (the designs' processes, each a BPMN file), checked now: a missing or non-BPMN file stops the start.
    const workflow = WorkflowDefinitions.load((model.files ?? []).filter((f) => path.basename(f) === "design.json"));
    const meta = new MetaApi({
      application: path.basename(config.project), ui, catalog: () => PageCatalog.build(entities, ui.toJSON()),
      superUserRole: auth.auth.settings.superUserRole,
      // The designer saves a page's layout for everyone in ui.json, checked as at start (anyone signed in may design).
      designer: { save: (pageId, entry) => ui.saveLayout(pageId, entry, config.folders.specs, entities, [...(model.roles?.keys() ?? [])]) },
      sources: {
        dataModel: () => ({ designs: designs().map(({ capability, design }) => ({ capability, design: { ...design, useCases: undefined, pages: undefined } })) }),
        useCases: () => ({ designs: designs().map(({ capability, design }) => ({ capability, useCases: design.useCases ?? {} })) }),
        accessControl: () => (fs.existsSync(authorizationFile) ? readJson(authorizationFile) : null),
        workflow: () => workflow.toJSON(),
        api: () => OpenApiDocument.build(entities, { title: path.basename(config.project), version: appVersion }).toJSON(),
      },
    });
    // Notes, messages and shares (specs/design/framework/share-component.md), over the store and the users.
    const share = ShareComponent.forApplication({
      specs: config.folders.specs, project: config.project, dataFile: config.folders.dataFile, store: engine.store, users: auth.auth.users,
      readRecord: (entity, id, caller) => engine.get(entity, id, caller), logins: !!auth.local, production: config.get("NODE_ENV") === "production",
    });
    this.#handle = createRoutes({
      engine, auth, events, share, runtimeLogFile: config.folders.logFile, runtimeLogLevel: config.logLevel,
      help: new RuntimeHelp({ model, engine, appDir: config.folders.app, callerOf: (req) => auth.callerOf(req) }),
      entityFromPath: (segment: string) => {
        const wanted = decodeURIComponent(segment || "").toLowerCase();
        return [...entities.keys()].find((name) => name.toLowerCase() === wanted || `${name.toLowerCase()}s` === wanted);
      },
      modelObject: () => Object.fromEntries(entities),
      // What the application says of itself: GET /meta and its parts (./MetaApi.ts).
      meta: (pathname: string) => meta.answer(pathname),
      metaChange: (pathname: string, method: string, body?: Record<string, unknown>) => meta.change(pathname, method, body),
      capabilities: () => (fs.existsSync(requirementsDir) ? loadCapabilities(requirementsDir, entities.sourceFiles, config.project) : []),
    } as Parameters<typeof createRoutes>[0]);
    this.server = http.createServer((req, res) => { void this.#serve(req, res); });
  }

  /** Listens, with the pages ready on the same server; the port actually bound (0 asks for any free one). */
  async listen(port: number, host: string): Promise<number> {
    if (this.pages) await this.pages.start(this.server);
    await new Promise<void>((resolve, reject) => { this.server.once("error", reject); this.server.listen(port, host, () => resolve()); });
    return (this.server.address() as AddressInfo).port;
  }

  async close(): Promise<void> {
    await this.pages?.close();
    await new Promise<void>((resolve) => { this.server.close(() => resolve()); this.server.closeAllConnections?.(); });
  }

  /** A browser origin allowed to call it, with its cookie: the local ones, or those MDE_RUNTIME_ORIGINS names. */
  allowedOrigin(origin: string | undefined): string | null {
    if (!origin) return null;
    const configured = this.#config.origins;
    if (configured.includes("*")) return origin;
    return configured.includes(origin) || (!configured.length && LOCAL_ORIGIN.test(origin)) ? origin : null;
  }

  async #serve(req: http.IncomingMessage, res: http.ServerResponse) {
    const origin = this.allowedOrigin(req.headers.origin);
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-role, x-actor, x-correlation-id, traceparent");
      // A page reads the correlation ID of each answer, to show it with an error and to follow it in the monitor.
      res.setHeader("Access-Control-Expose-Headers", "X-Correlation-Id");
      // The session cookie travels with a page's `fetch(…, { credentials: "include" })`.
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    if (req.method === "OPTIONS") { res.writeHead(origin ? 204 : 403); res.end(); return; }
    // The project is this server's own: a client's ?folder= (which the Workbench needs) names nothing here.
    const url = new URL(req.url || "/", "http://localhost");
    if (url.searchParams.has("folder")) { url.searchParams.delete("folder"); req.url = url.pathname + url.search; }
    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        application: path.basename(this.#config.project), project: this.#config.project, status: "healthy",
        source: this.#model.source, persistence: this.#config.persistence, entities: this.#model.entities.size, auth: this.#authMode,
        // the design's faults the start left out (MODEL_ERROR=leave-out): it runs, without those parts
        ...(this.modelErrors.length ? { modelErrors: this.modelErrors } : {}),
      }));
      return;
    }
    // One port: the runtime's API first, then the application's own routes, then its pages.
    if (!isRuntimePath(url.pathname)) {
      if (this.#appRoutes && await this.#appRoutes(req, res)) return;
      if (this.pages) {
        // The pages live under their base; the bare root goes there.
        if (url.pathname === "/" && this.pages.base !== "/") { res.writeHead(302, { Location: this.pages.base }); res.end(); return; }
        if (this.pages.owns(url.pathname)) return this.pages.handle(req, res);
      }
    }
    await this.#handle(req, res);
  }
}
