// The application: the one object that builds the components, holds them, and starts and stops them
// (docs/runtime-application-architecture.md §24). An application extends it and adds only what is its
// own; one with no class of its own runs as a plain Application.
//
//   // app/backend/app.ts
//   import { Application } from "@ai-mde/runtime";
//   export class HRPrototype extends Application {
//     entityClasses = { ProjectAssignment, Employee };
//     configure(c) { c.provide("authorizer", (c) => new OwnAuthorizer(c)); }
//     async onStart() { this.log.info("ready"); }
//   }
//   if (import.meta.main) Application.main(HRPrototype);
//
// `mde runtime` (and a Workbench that starts the runtime) loads the same module and runs its
// Application subclass, or a plain Application with the module's `entityClasses`.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";
import os from "node:os";
import { Auth, AuthSettings, Principal as AuthPrincipal } from "@ai-mde/auth";
import { Container } from "./Container.ts";
import { Config } from "./Config.ts";
import { Logger } from "../services/Logger.ts";
import { createLogSink } from "../services/logging.js";
import { loadApplication, appModuleFile, type LoadedApplication } from "../meta/load.ts";
import { createStore } from "../store/index.ts";
import type { Store } from "../store/Store.ts";
import { Engine } from "../engine/Engine.ts";
import { DefaultEntityClassFactory, type EntityClassFactory } from "../entity/EntityClassFactory.ts";
import { loadSeed } from "../engine/seed.js";
import { SYSTEM, SYSTEM_PRINCIPAL } from "../engine/Caller.ts";
import type { Authorizer } from "../engine/Authorizer.ts";
import { GrantAuthorizer } from "../engine/GrantAuthorizer.ts";
import type { TransactionObserver } from "../engine/TransactionObserver.ts";
import { FeatureRegistry } from "../features/FeatureRegistry.ts";
import type { Context } from "../entity/Context.ts";
import type { Principal, TransactionData } from "../entity/types.ts";
import { RuntimeAuth } from "../auth/RuntimeAuth.ts";
import { RuntimeUserStore } from "../auth/RuntimeUserStore.ts";
import { UserAccountMappings } from "../auth/UserAccountMappings.ts";
import { UserAccountReconciler } from "../auth/UserAccountReconciler.ts";
import { HttpApi } from "../http/HttpApi.ts";
import { PageServer } from "../http/PageServer.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { BusinessEvents } from "../events/BusinessEvents.ts";
import { StoreEventOutbox } from "../events/StoreEventOutbox.ts";
import { HandlerConsumer } from "../events/HandlerConsumer.ts";
import { WebhookConsumer } from "../events/WebhookConsumer.ts";
import type { EventOutbox } from "../events/EventOutbox.ts";
import type { Consumer } from "../events/Consumer.ts";
import { ProcessConsumer } from "../process/ProcessConsumer.ts";
import type { ProcessEngine } from "../process/ProcessEngine.ts";
import type { ProcessHost } from "../process/ProcessHost.ts";
import { ProcessAdapters } from "../process/ProcessAdapters.ts";
import { ProcessDeployer } from "../process/ProcessDeployer.ts";
import { MACHINE_HEADER, type MachineIdentity } from "../auth/RuntimeAuth.ts";

/** The names the runtime's components are provided under. */
export const Component = {
  Config: "config", Log: "log", Model: "model", Store: "store", Users: "users", Auth: "auth",
  Features: "features", EntityFactory: "entityFactory", Authorizer: "authorizer", ProcessEngine: "processEngine", Events: "events", EventOutbox: "eventOutbox", EventConsumers: "eventConsumers", Engine: "engine", Authenticator: "authenticator", Pages: "pages", Api: "api",
} as const;

export type ApplicationOptions = { project?: string; port?: number; host?: string; methodDir?: string; env?: Record<string, string | undefined> };

/** An Entity Class given by its class (named after the entity, or with a static `entity`), or by entity name. */
type EntityClasses = Record<string, unknown> | (Function & { entity?: string })[];

export class Application implements TransactionObserver {
  readonly container = new Container();
  readonly options: ApplicationOptions;
  /** The application's Entity Classes; none: the runtime's base for every entity. */
  entityClasses?: EntityClasses;
  #started = false;
  #port?: number;
  /** The runtime's own principal for the components that call its API (the process engine): a new token each start. */
  #machine?: MachineIdentity;

  constructor(options: ApplicationOptions = {}) {
    this.options = options;
  }

  /** Replaces or adds components (`c.provide(name, provider)`); nothing by default. */
  configure(_c: Container): void {}

  /** After the application has started, before it serves its first request; nothing by default. */
  async onStart(): Promise<void> {}
  /** Before it stops; nothing by default. */
  async onStop(): Promise<void> {}

  // The application-wide transaction hooks, for every transaction, before each changed entity's
  // Entity Class (§9). Only the Application gets beforeTransaction. Nothing by default.
  async beforeTransaction(_ctx: Context): Promise<void> {}
  async beforeCommit(_data: TransactionData, _ctx: Context): Promise<void> {}
  async afterCommit(_data: TransactionData, _ctx: Context): Promise<void> {}
  async afterRollback(_data: TransactionData, _ctx: Context, _error: unknown): Promise<void> {}
  async afterTransaction(_data: TransactionData, _ctx: Context, _outcome: "committed" | "rolledBack"): Promise<void> {}

  /**
   * The application's own HTTP routes, on the runtime's port: asked for every request that is not
   * the runtime's (its API, /auth, /help, …), before the pages. True when it answered; none by default.
   * Its own code is responsible for who may call it: the runtime's authentication and Authorization
   * apply to the runtime's routes, not to these.
   */
  async handleRequest(_req: IncomingMessage, _res: ServerResponse): Promise<boolean> { return false; }

  // ---- the components, once started ----

  get config(): Config { return this.container.resolved(Component.Config); }
  get log(): Logger { return this.container.resolved(Component.Log); }
  get model(): LoadedApplication { return this.container.resolved(Component.Model); }
  get store(): Store { return this.container.resolved(Component.Store); }
  get auth(): Auth { return this.container.resolved(Component.Auth); }
  get authorizer(): Authorizer { return this.container.resolved(Component.Authorizer); }
  get features(): FeatureRegistry { return this.container.resolved(Component.Features); }
  get engine(): Engine { return this.container.resolved(Component.Engine); }
  /** The business events: the outbox, the subscriptions, their delivery (docs/business-events.md). */
  get events(): BusinessEvents { return this.container.resolved(Component.Events); }
  get authenticator(): RuntimeAuth { return this.container.resolved(Component.Authenticator); }
  get api(): HttpApi { return this.container.resolved(Component.Api); }
  /** The port it serves on, once started. */
  get port(): number | undefined { return this.#port; }

  /** Any component, including one the application added (`app.get("mailer")`). */
  get<T = unknown>(name: string): Promise<T> { return this.container.get<T>(name); }

  /** Runs `fn(ctx)` in one transaction, as `principal`: all of it is stored, or none. */
  transaction<T>(principal: Principal, fn: (ctx: Context) => Promise<T>, operation = "application"): Promise<T> {
    return this.engine.transaction({ principal }, (tx) => fn(this.engine.context(tx, operation)), operation);
  }

  // ---- starting and stopping ----

  /** Builds the components (the runtime's, then the application's `configure`), loads the data and the users, serves HTTP, then `onStart()`. */
  async start(): Promise<this> {
    if (this.#started) throw new Error("The application has already started");
    this.#started = true;
    try {
    this.#provideDefaults();
    this.configure(this.container);
    const c = this.container;
    const config = await c.get<Config>(Component.Config);
    // Application plugins are registered by configure(c); selection is data, not a core edit.
    const selectedAdapters = config.get("MDE_ADAPTERS");
    if (selectedAdapters) {
      let selections: unknown;
      try { selections = JSON.parse(selectedAdapters); }
      catch { throw new Error("MDE_ADAPTERS must be a JSON object of capability to plugin id"); }
      if (!selections || typeof selections !== "object" || Array.isArray(selections))
        throw new Error("MDE_ADAPTERS must be a JSON object of capability to plugin id");
      for (const [capability, id] of Object.entries(selections)) {
        if (typeof id !== "string" || !id) throw new Error(`MDE_ADAPTERS.${capability} must name a plugin`);
        c.selectPlugin(capability, id);
      }
    }
    // MDE_PROCESSES installs a process adapter, unless the application provides its own engine.
    const processes = config.get("MDE_PROCESSES");
    if (processes && !c.has(Component.ProcessEngine)) {
      c.provide(Component.ProcessEngine, async () => (await ProcessAdapters.load(processes, config.folders.app)).createProcessEngine(this.#processHost(config)));
    }
    await c.get(Component.Log);
    const engine = await c.get<Engine>(Component.Engine);
    const store = await c.get<Store>(Component.Store);
    const auth = await c.get<Auth>(Component.Auth);
    // No-login mode trusts role headers: never expose it on a network listener, unless the
    // application says so deliberately (a prototype in a container, reached only through its host).
    if (!auth.settings.local && !["127.0.0.1", "::1", "[::1]", "localhost"].includes(config.host)) {
      if (!config.flag("AUTH_NONE_ALLOW_NETWORK")) throw new Error(`AUTH_MODE=none is development-only and binds to loopback; HOST=${config.host} would let anyone on the network name any role. Use AUTH_MODE=local, or set AUTH_NONE_ALLOW_NETWORK=1 if this listener is reachable only by you (a container's own network)`);
      this.log.warn(`AUTH_MODE=none on ${config.host} (AUTH_NONE_ALLOW_NETWORK=1): every caller names its own role; nothing here is authenticated`);
    }
    fs.mkdirSync(path.dirname(config.folders.logFile), { recursive: true });
    // In the engine's transactions, as the system, so the commit-time hooks run once, after the
    // store has really committed (never for a seed record that is undone with the rest).
    if (!store.load() && fs.existsSync(config.folders.seedFile)) await engine.transaction(SYSTEM, () => loadSeed(engine, config.folders.seedFile), "seed");
    if (auth.settings.local) await this.#prepareUsers(auth, engine, config.folders.seedFile);
    // Prepare durable subscriptions before opening the inbound HTTP listener.
    const events = await c.get<BusinessEvents>(Component.Events);
    await events.start({ intervalSeconds: config.number("EVENT_DISPATCH_INTERVAL_SECONDS", 30), warn: (m) => this.log.warn(m) });
    const api = await c.get<HttpApi>(Component.Api);
    this.#port = await api.listen(config.port, config.host);
    // The processes, once the API answers (the engine calls it): the engine made, app/processes deployed.
    if (c.has(Component.ProcessEngine)) {
      const deployed = await ProcessDeployer.deploy(await c.get<ProcessEngine>(Component.ProcessEngine), path.join(config.folders.app, "processes"), SYSTEM_PRINCIPAL.id, config.folders.specs);
      if (deployed.length) this.log.info(`processes deployed: ${deployed.map((d) => `${d.processKey}@${d.version}`).join(", ")}`);
    }
    const model = this.model;
    this.log.info(`MDE runtime for ${config.project} at http://${config.host}:${this.#port} (model: ${model.source}, ${model.entities.size} entities; persistence: ${config.persistence}; auth: ${auth.settings.mode}${auth.settings.bypass ? " with bypass" : ""}; log level ${config.logLevel})`);
    console.log(`MDE runtime for ${config.project} at http://${config.host}:${this.#port} (model: ${model.source}, ${model.entities.size} entities; persistence: ${config.persistence}; auth: ${auth.settings.mode}; log: ${config.folders.logFile}, level ${config.logLevel})`);
    await this.onStart();
    return this;
    } catch (error) {
      try { await this.stop(); }
      catch (cleanupError) { console.error("MDE startup cleanup failed:", cleanupError); }
      throw error;
    }
  }

  /** `onStop()`, then stops serving and closes the store: only what was made (a start that failed half-way stops cleanly). */
  async stop(): Promise<void> {
    if (!this.#started) return;
    this.#started = false;
    const made = new Set(this.container.madeNames);
    const errors: unknown[] = [];
    const cleanup = async (fn: () => void | Promise<void>) => {
      try { await fn(); } catch (error) { errors.push(error); }
    };
    await cleanup(() => this.onStop());
    // The process engine first: it calls the application's API, which closes next.
    if (made.has(Component.ProcessEngine)) await cleanup(async () => { await this.container.resolved<ProcessEngine>(Component.ProcessEngine).close?.(); });
    if (made.has(Component.Events)) await cleanup(() => this.events.stop());
    if (made.has(Component.Api)) await cleanup(() => this.api.close());
    if (made.has(Component.Store)) await cleanup(() => (this.store as { close?: () => Promise<void> }).close?.());
    await cleanup(() => this.container.dispose([Component.ProcessEngine, Component.Events, Component.Api, Component.Pages, Component.Store]));
    if (errors.length) throw new AggregateError(errors, "MDE application shutdown encountered errors");
  }

  /** The runtime's components, each from those it needs. */
  #provideDefaults() {
    const c = this.container;
    const project = this.options.project ?? process.cwd();
    c.provide(Component.Config, () => new Config(project, this.options));
    c.provide(Component.Log, async (c) => {
      const config = await c.get<Config>(Component.Config);
      return new Logger("app", undefined, createLogSink(config.folders.logFile, config.logLevel));
    });
    c.provide(Component.Model, async (c) => {
      const config = await c.get<Config>(Component.Config);
      return loadApplication(config.folders.specs, {
        entityDirs: config.folders.entityDirs, useCaseDirs: config.folders.useCaseDirs, methodDir: config.methodDir,
        entityClasses: this.entityClasses ? Application.#byEntity(this.entityClasses) : undefined,
      });
    });
    c.provide(Component.Store, async (c) => {
      const [config, model] = [await c.get<Config>(Component.Config), await c.get<LoadedApplication>(Component.Model)];
      // Registered application providers replace this default without any runtime changes.
      return createStore({ entities: model.entities }, config.environment, config.folders.dataFile);
    });
    c.provide(Component.Users, async (c) => new RuntimeUserStore(await c.get<Store>(Component.Store)));
    c.provide(Component.Auth, async (c) => {
      const [config, model] = [await c.get<Config>(Component.Config), await c.get<LoadedApplication>(Component.Model)];
      const settings = AuthSettings.fromEnvironment(config.environment, { usersMapped: UserAccountMappings.all(model.entities).length > 0 });
      return new Auth({ settings, users: await c.get<RuntimeUserStore>(Component.Users), knownRoles: () => [...model.roles.keys()] });
    });
    c.provide(Component.Features, () => new FeatureRegistry());
    c.provide(Component.EntityFactory, () => new DefaultEntityClassFactory());
    c.provide(Component.Authorizer, async (c) => new GrantAuthorizer((await c.get<LoadedApplication>(Component.Model)).entities));
    // Replace either capability in configure(c), without replacing the event framework itself.
    c.provide(Component.EventOutbox, async (c) => new StoreEventOutbox(await c.get<Store>(Component.Store)));
    c.provide(Component.EventConsumers, async (c) => {
      const config = await c.get<Config>(Component.Config);
      // `do: { process }` reaches the application's process engine, when it provides one (Component.ProcessEngine).
      const processes = new ProcessConsumer({ engine: () => c.get<ProcessEngine>(Component.ProcessEngine), available: () => c.has(Component.ProcessEngine) });
      return [new HandlerConsumer(this), new WebhookConsumer({ setting: (key) => config.get(key) }), processes] as Consumer[];
    });
    c.provide(Component.Events, async (c) => {
      const [config, model] = [await c.get<Config>(Component.Config), await c.get<LoadedApplication>(Component.Model)];
      const log = (await c.get<Logger>(Component.Log)).for("events");
      return new BusinessEvents({
        events: model.events, subscriptions: model.subscriptions, entities: model.entities, useCases: model.useCases,
        store: await c.get<Store>(Component.Store),
        outbox: await c.get<EventOutbox>(Component.EventOutbox),
        consumers: await c.get<Consumer[]>(Component.EventConsumers),
        source: path.basename(config.project),
        // A label is read when the occurrence is recorded, by the engine (made by then).
        labelOf: async (entity, id, record) => this.engine.businessLabel(entity, record ?? await this.store.get(entity, id)),
        dispatch: {
          // One sender per process: a lease names it, so two instances never deliver the same occurrence.
          sender: config.get("EVENT_SENDER_ID") || `${os.hostname()}:${process.pid}`,
          leaseSeconds: config.number("EVENT_LEASE_SECONDS", 60), maxAttempts: config.number("EVENT_MAX_ATTEMPTS", 8),
          log: { warn: (m) => log.warn(m), error: (m) => log.error(m) },
        },
      });
    });
    c.provide(Component.Engine, async (c) => {
      const model = await c.get<LoadedApplication>(Component.Model);
      const auth = await c.get<Auth>(Component.Auth);
      const events = await c.get<BusinessEvents>(Component.Events);
      return new Engine({
        entities: model.entities, useCases: model.useCases, store: await c.get<Store>(Component.Store),
        features: await c.get<FeatureRegistry>(Component.Features), authorizer: await c.get<Authorizer>(Component.Authorizer),
        log: (await c.get<Logger>(Component.Log)).for("engine"), entityFactory: await c.get<EntityClassFactory>(Component.EntityFactory),
        users: auth.settings.local ? auth.provisioner : undefined, observer: this, events: events.catalog.empty ? undefined : events,
        // Linking a record to a user who already exists gives that user the record's roles: the
        // system (the seed, the reconciler) and the user administrator only.
        linksUsers: (principal: Principal) => principal.id === SYSTEM_PRINCIPAL.id
          || (!!auth.settings.adminRole && principal.roles.some((r) => r.toLowerCase() === auth.settings.adminRole!.toLowerCase())),
      });
    });
    c.provide(Component.Authenticator, async (c) => {
      const config = await c.get<Config>(Component.Config);
      return new RuntimeAuth({ auth: await c.get<Auth>(Component.Auth), workbenchToken: Application.#writeWorkbenchToken(config.folders.logFile), machine: this.#machineOf(config) });
    });
    // The application's pages on the runtime's port (docs/start-without-building.md): app/frontend/,
    // through Vite in development, built in production; none when it has no frontend, or MDE_SERVE_PAGES=false.
    c.provide(Component.Pages, async (c) => {
      const config = await c.get<Config>(Component.Config);
      return PageServer.forApp(config.folders.app, {
        serve: !["false", "0", "no", "off"].includes(String(config.get("MDE_SERVE_PAGES") ?? "").trim().toLowerCase()),
        production: config.get("NODE_ENV") === "production",
        log: (await c.get<Logger>(Component.Log)).for("pages"),
      });
    });
    c.provide(Component.Api, async (c) => new HttpApi({
      config: await c.get<Config>(Component.Config), model: await c.get<LoadedApplication>(Component.Model),
      engine: await c.get<Engine>(Component.Engine), auth: await c.get<RuntimeAuth>(Component.Authenticator),
      authMode: (await c.get<Auth>(Component.Auth)).settings.mode,
      events: await c.get<BusinessEvents>(Component.Events).then((e) => (e.catalog.empty ? undefined : e)),
      pages: await c.get<PageServer | null>(Component.Pages),
      appRoutes: (req, res) => this.handleRequest(req, res),
      processes: { engine: () => c.get<ProcessEngine>(Component.ProcessEngine), available: () => c.has(Component.ProcessEngine), adminRole: (await c.get<Auth>(Component.Auth)).settings.adminRole },
      // External events are reported by the process engine (its own principal) and the administrator.
      mayReportEvents: (caller) => {
        const principal = caller.principal;
        const admin = this.auth.settings.adminRole?.toLowerCase();
        return principal?.id === Application.ENGINE_PRINCIPAL_ID || (!!admin && !!principal?.roles.some((r) => r.toLowerCase() === admin));
      },
    }));
  }

  /** The id of the process engine's principal (its work items' `createdBy`, its assignments' `assignedBy`). */
  static readonly ENGINE_PRINCIPAL_ID = "process-engine";

  /** The machine identity of this start, made once, whichever asks first (the authentication, a process adapter). */
  #machineOf(config: Config): MachineIdentity {
    return this.#machine ??= {
      token: randomBytes(32).toString("base64url"),
      principal: new AuthPrincipal({ id: Application.ENGINE_PRINCIPAL_ID, name: "Process engine", roles: [config.get("PROCESS_ENGINE_ROLE") || "processEngine"] }),
    };
  }

  /** What a process adapter the runtime installs is given (process/ProcessHost.ts). */
  #processHost(config: Config): ProcessHost {
    const log = this.log.for("process");
    const loopback = ["0.0.0.0", "::", "[::]"].includes(config.host) ? "127.0.0.1" : config.host;
    return {
      apiUrl: () => `http://${loopback}:${this.#port ?? config.port}`,
      headers: { [MACHINE_HEADER]: this.#machineOf(config).token },
      principal: { id: Application.ENGINE_PRINCIPAL_ID, role: this.#machineOf(config).principal.roles[0] },
      environment: config.environment, persistence: config.persistence,
      folders: { app: config.folders.app, dataFile: config.folders.dataFile },
      serverId: config.get("EVENT_SENDER_ID") || `${os.hostname()}:${process.pid}`,
      log: { info: (m) => log.info(m), warn: (m) => log.warn(m), error: (m) => log.error(m), debug: (m) => log.debug(m) },
    };
  }

  /**
   * The users, up to date before the first request: the seed's `$users` (people who are no record, an
   * administrator), created once; and a user for every record of an entity that applies user-account.
   */
  async #prepareUsers(auth: Auth, engine: Engine, seedFile: string) {
    const seed = fs.existsSync(seedFile) ? JSON.parse(fs.readFileSync(seedFile, "utf8")) : {};
    if (Array.isArray(seed.$users)) await engine.transaction(SYSTEM, () => auth.seed.load(seed.$users), "seed users");
    const mappings = UserAccountMappings.all(this.model.entities);
    const transaction = <T>(work: () => Promise<T>) => engine.transaction(SYSTEM, work, "reconcile users");
    const { refused } = await new UserAccountReconciler({ store: engine.store, provisioner: auth.provisioner, mappings, transaction }).reconcile();
    if (refused.length) this.log.warn(`${refused.length} record(s) have no user: ${refused.slice(0, 20).join("; ")}`);
  }

  /** A new token each start, beside the log, readable by this user alone: the Workbench sends it to bypass Authorization. */
  static #writeWorkbenchToken(logFile: string) {
    const token = randomBytes(32).toString("base64url");
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(logFile), ".runtime-token"), token, { mode: 0o600 });
    return token;
  }

  static #byEntity(given: EntityClasses): Record<string, unknown> {
    if (!Array.isArray(given)) return given;
    return Object.fromEntries(given.map((cls) => [cls.entity ?? cls.name, cls]));
  }

  // ---- the ways an application starts ----

  /**
   * The application of a project: the Application subclass its app/backend/app.ts exports (default,
   * or by any name), or a plain Application with the module's `entityClasses`.
   */
  static async forProject(project: string, options: Omit<ApplicationOptions, "project"> = {}): Promise<Application> {
    const config = new Config(project, options);
    const file = appModuleFile(config.folders.specs);
    if (!file) return new Application({ ...options, project });
    const module = await import(pathToFileURL(file).href);
    const AppClass = [module.default, ...Object.values(module)].find((v) => Application.#isApplicationClass(v)) as (typeof Application) | undefined;
    if (AppClass) return new AppClass({ ...options, project });
    const app = new Application({ ...options, project });
    app.entityClasses = (module.entityClasses ?? module.default?.entityClasses ?? {}) as EntityClasses;
    return app;
  }

  /**
   * Runs the application when its module is run directly (`node app/backend/app.ts`):
   * `if (import.meta.main) Application.main(MyApp)`. The project is the folder with the mde.json
   * above the current directory; it stops on SIGINT and SIGTERM.
   */
  static async main(AppClass: typeof Application = Application, options: ApplicationOptions = {}): Promise<Application> {
    const app = new AppClass({ ...options, project: options.project ?? Application.#projectFrom(process.cwd()) });
    try { await app.start(); }
    catch (error) { console.error(`The application did not start: ${(error as Error).message}`); process.exitCode = 1; await app.stop().catch(() => undefined); return app; }
    const stop = () => { void app.stop().then(() => process.exit(0)); };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    return app;
  }

  /**
   * A class extending Application: this one, or the same class from another copy of the runtime
   * package (the application's own node_modules), which `instanceof` would not recognize.
   */
  static #isApplicationClass(value: unknown): boolean {
    if (typeof value !== "function" || value === Application) return false;
    for (let p = Object.getPrototypeOf(value); p && p !== Function.prototype; p = Object.getPrototypeOf(p)) {
      if (p === Application || (p.name === "Application" && typeof p.forProject === "function" && typeof p.main === "function")) return true;
    }
    return false;
  }

  static #projectFrom(dir: string): string {
    for (let at = path.resolve(dir); ; at = path.dirname(at)) {
      if (fs.existsSync(path.join(at, "mde.json"))) return at;
      if (path.dirname(at) === at) return path.resolve(dir);
    }
  }
}
