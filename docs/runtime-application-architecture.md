---
type: proposal
title: The MDE runtime and the application
status: draft, for discussion
date: 2026-10-17
---

# The MDE runtime and the application

How an application runs on the MDE runtime: its components, who starts whom, where the configuration comes from, how a request flows through them, and how the application's own code is called. It describes what is built today (`@ai-mde/runtime` 0.3.0) and proposes the shape it should take:

- **The application is the seed object.** One `Application` instance reads the configuration, builds the components, loads the model, starts the runtime, and holds them all. The runtime calls back into it.
- **Each concern is a component** behind an interface, with a default the runtime provides and a seam where the application replaces it: configuration, logging, authentication, authorization, the model, the store, the engine, Features, Entity Classes, the API.
- **Base classes for what the application writes:** `Application` and `EntityClass`.
- **It realizes the [portable lifecycle contract](portable-application-lifecycle.md):** the contract says what must happen at each point, on any stack; this paper says how the MDE runtime does it (§9, the mapping).

Events and notifications come next, and are designed on their own (§12).

## 1. Components

| Component | Responsibility | Default (runtime) | Today | The application may |
|---|---|---|---|---|
| **Configuration** | The settings, from `.env` over the process environment, typed and validated once | `Config` | read separately by `mde runtime`, the Workbench, the pages' server | add its own settings |
| **Logging** | One log per application, with levels; correlation id per request | `Logger` writing `app/logs/runtime.log`, level `MDE_LOG_LEVEL` | built: `logLine`, and a `Logger` class for `ctx.log` | send it elsewhere too (a file per day, a collector) |
| **Authentication** | Who is calling: a principal (id, name, roles) from the request | `DemoAuthenticator`: a login as one of the seed's demo users, with the development password (decision 2) | the role header (`x-role`), trusted as sent | replace it (sessions, OIDC, an API key) |
| **Authorization** | May this principal run this operation on this record; which records may it read | `GrantAuthorizer`: the generated Authorization (`authorization.json`), with conditional grants | built (`assertAuthorized`), for operations; reads are not filtered | add rules of its own (record ownership) |
| **Model (Meta)** | The application's model, from the design; validated | `loadApplication` | built | (not replaced: the design is the source) |
| **Store** | The records, in transactions | `JsonStore`, `PostgresStore` (`MDE_PERSISTENCE`) | built | supply another store |
| **Engine** | The frame around every read and change: authorization, the transaction, refusals, history | `Engine` | built: the class `Engine`, the frame; the entity's work is its Entity Class | (not replaced) |
| **Features** | The optional Features the runtime realizes; at load, each adds its handlers to the entities it applies to (`initHooks`) | `FeatureRegistry` | built: `initHooks`, at load | register its own Feature |
| **Entity Classes** | An entity's work: its operations, carried out from the design; rules no condition can say | `EntityClass` base (from the design) | built: a class extending `EntityClass` (a module of functions is still accepted, for code rules) | override what differs |
| **API** | HTTP: `/api/<entity>`, `/model`, `/use-cases`, `/health` | `HttpApi` | built (`createRoutes`) | add routes of its own |
| **Health** | Whether the application and its dependencies work | `/health` | built | add checks (another system) |

```mermaid
flowchart TB
  subgraph App["Application (app/backend/app.ts) — the one instance"]
    direction TB
    CFG[Config]
    LOG[Logger]
    AUTHN[Authenticator]
    AUTHZ[Authorizer]
    META[Model / Meta]
    STORE[(Store)]
    ENG[Engine]
    FEAT[Features]
    EC[Entity Classes]
    API[HTTP API]
  end
  ENV[[.env]] --> CFG
  DESIGN[[specs/design]] --> META
  API --> AUTHN
  API --> ENG
  ENG --> AUTHZ
  ENG --> STORE
  ENG --> FEAT
  ENG --> EC
  ENG -. model .-> META
  CFG -.-> LOG & STORE & API & AUTHN
  LOG -.- API & ENG & EC
```

Each component is created by the `Application`, from its configuration, in an order that lets later ones use earlier ones (configuration, then logging, then the model, store, authentication, authorization, Features, engine, API). The application reaches any of them through itself (`app.log`, `app.store`, `app.model`, or `app.get(name)` for one it added), and so does each Entity Class (`this.app`).

The API authenticates; the **engine** authorizes. Whatever calls the engine (HTTP, a scheduled job, the application's own code) goes through the same authorization.

## 2. Base classes

### Application

The runtime provides `Application`; the application extends it and adds only what is its own.

```ts
// app/backend/app.ts
import { Application } from "@ai-mde/runtime";
import { ProjectAssignment } from "./ProjectAssignment.ts";

export class HRPrototype extends Application {
  entityClasses = [ProjectAssignment];                 // what the design cannot say

  // Replace or add components (see Wiring, below); everything else is the runtime's default.
  // configure(c: Container) { c.provide("authenticator", (c) => new SessionAuthenticator(c.get("config"))); }

  async onStart() { this.log.info("HR-Prototype ready"); }   // lifecycle hooks; defaults do nothing
}

Application.main(HRPrototype);                         // when run directly: one instance, started
```

What `Application` does, and the seams:

| Member | Default |
|---|---|
| `static main(AppClass)` | when the module is run directly: create the one instance, `start()`, stop on SIGINT/SIGTERM |
| `static instance` | the one instance (the singleton) |
| `config`, `log`, `model`, `store`, `engine`, `authenticator`, `authorizer`, `features`, `api` | the components, built in `start()` |
| `get(name)` | any component, by name, including one the application added (`app.get("mailer")`) |
| `configure(c)` | nothing: the runtime's defaults. An override replaces or adds components |
| `transaction(principal, fn)` | runs `fn(ctx)` in one transaction, as that principal (§5) |
| `beforeTransaction`, `beforeCommit`, `afterCommit`, `afterRollback`, `afterTransaction` | the transaction hooks (§5); nothing by default |
| `start()` | resolves the components, loads the model (checking every `code` rule's method against `entityClasses`), seeds an empty JSON store, serves HTTP, then `onStart()` |
| `stop()` | `onStop()`, then stops HTTP, closes the store |
| `onStart()`, `onStop()` | nothing |

### EntityClass

**The base `EntityClass` does an entity's work; a custom class overrides only what differs.** Every entity has an Entity Class: its own, if the application writes one, else the base. The base carries out each operation the design gives the entity, from the design alone. That is the work the engine does today:

```ts
// runtime: the base, from the design (simplified)
export class EntityClass {
  async create(input, ctx) {
    const record = this.prepare(input);           // defaults, generated key
    await this.beforeCreate(record, ctx);        // a hook: may set values; nothing by default
    await this.validate(record, ctx);            // the final record: required values, types, references
    await this.checkRules(record, ctx);          // the design's rules for this operation (conditions, unique, code)
    const stored = await this.write(record, ctx); // Features, then the store
    await this.afterCreate(stored, ctx);         // a hook, still in the transaction
    return stored;
  }
  async update(current, patch, ctx) { … }        // merge the patch, beforeUpdate, validate the whole record, rules,
                                                 // write only if the version is unchanged (optimistic locking), afterUpdate
  async transition(name, current, ctx) { … }     // from-state check, beforeTransition, validate, rules, write, afterTransition
  async delete(current, ctx) { … }               // beforeDelete, referenced-by check (or soft delete), write, afterDelete
  async get(id, ctx) { … }  async list(filters, ctx) { … }   // beforeQuery, the read restriction, the store, afterQuery

  // Hooks, empty by default: the usual place to add behaviour.
  async beforeCreate(record, ctx) {}  async beforeUpdate(record, ctx) {}   // ctx.current: the stored record
  async afterCreate(record, ctx) {}   async afterUpdate(record, ctx) {}
}
```

```ts
// app/backend/ProjectAssignment.ts: only what differs
import { EntityClass } from "@ai-mde/runtime";

export class ProjectAssignment extends EntityClass {
  // A code rule's method, by the name the design gives (rules.assignment-commitment.method).
  async assignmentCommitment(record, ctx) {
    if (ctx.entity === "Employee") return this.employmentKeepsAssignments(record);
    const overlapping = (await ctx.tx.records("ProjectAssignment")).filter(/* … */);
    if (total > 100) this.refuse(`Allocation would total ${total}% on ${day}.`);   // throws
    return true;
  }

  // A hook: behaviour the design does not say (here, a note for the coordinator).
  async afterCreate(record, ctx) { ctx.log.info(`assigned ${record.assigns} to ${record.belongsTo}`); await super.afterCreate(record, ctx); }

  // An operation of the design that is neither create, update, delete nor a transition
  // (`assignSkill`, say) is a method of the same name; the base refuses it until one is written.
}
```

**What a custom class may override, and the order of preference:**
1. **Nothing.** Say it in the design: a condition, a `unique` rule, a Feature. The base carries it out.
2. **A `code` rule's method,** for a rule no condition can say.
3. **A hook** (`beforeCreate`, `afterUpdate` …), for behaviour around an operation.
4. **An operation itself** (`create`, `update` …), only when the hooks cannot say it. It calls `super.create(...)`, so the rules, the Features and the write still happen.
5. **An operation of the design with no default** (anything but create, read, update, delete and the transitions): a method of the same name, which the runtime calls for `POST /api/<Entity>/<operation>`. It changes records only through `ctx.tx.run`, so every change it makes goes through that operation's own authorization, rules, Features and hooks.

**What stays in the engine, around every Entity Class,** so no override can skip it:
- the transaction (begin, commit, rollback);
- authorization, before the Entity Class is called, and the read restriction on every read;
- turning a refusal into its designed status, code and rule;
- history;
- the request log.

A hook may change the record (before the write); it can never waive a check. `validate` and `checkRules` run on the record as the hooks left it.

An Entity Class does the entity's work inside that frame, and cannot open its own transaction or skip authorization.

| Member | What it gives |
|---|---|
| `create`, `update`, `transition`, `delete`, `get`, `list` | the entity's operations, carried out from the design |
| `prepare`, `validate`, `checkRules`, `write` | the steps, for an override to call |
| `beforeQuery`, `afterQuery`, `beforeCreate`, `afterCreate`, `beforeUpdate`, `afterUpdate`, `beforeTransition`, `afterTransition`, `beforeDelete`, `afterDelete` | the operation hooks, empty by default |
| `beforeCommit`, `afterCommit`, `afterRollback`, `afterTransaction` | the transaction hooks (§5), empty by default |
| `app` | the application (and through it the model, the configuration, the components); injected |
| `entity` | the entity it belongs to, as the model has it; injected |
| `refuse(message)` | throws a refusal: the operation's designed refusal for the rule being checked, with this message; outside a rule (in `beforeCommit`, say), `422 business-rule` with no rule |

Everything about the call itself comes in `ctx` (below): who is calling, the transaction, the logger.

**An Entity Class is stateless.** Its only fields are what is injected (`app`, `entity`), set once and never changed. Everything it decides from is passed in: the input, the record, and `ctx`, through which it reads in the change's transaction (`ctx.tx.records`, `ctx.tx.get`). Anything that must last between calls (a cache, a connection, settings) belongs to the `Application` or a component, reached through `this.app`. That is what makes one shared instance safe under simultaneous requests, and each decision repeatable.

The runtime makes **one instance per entity**, owned by the application: the application's class for the entity if there is one, else the base. A `code` rule's method is found by the name the design gives (`rule.method`), on the class of the entity the rule is evaluated on. When the model loads, every `code` rule's method, and every operation of the design with no default, must exist on its entity's class, or the model does not load.

### Features: hooks the entity is given at load

A Feature takes part in an entity's lifecycle by adding handlers to the entity, once, when the model loads. Nothing is looked up per call.

```ts
// runtime: the entity loader, for each entity
for (const { feature, config } of features.enabledFor(entity))   // the design's Features and the catalog's defaults, in catalog order
  feature.initHooks(entity, config);

// runtime: a Feature
export class AuditFeature extends Feature {
  initHooks(entity, config) {
    entity.addHandler(LifecyclePoint.BeforeCreate, (record, ctx) => { record.createdBy = ctx.principal.id; record.createdAt = now(); });
    entity.addHandler(LifecyclePoint.BeforeUpdate, (record, ctx) => { record.updatedBy = ctx.principal.id; record.updatedAt = now(); });
  }
}

export class SoftDeleteFeature extends Feature {
  initHooks(entity, config) {
    const field = config.field || "deactivatedAt";
    entity.addHandler(LifecyclePoint.BeforeQuery, (query) => { if (query.kind === "list") query.where((r) => !r[field]); });  // lists; by id it is still there
    entity.addHandler(LifecyclePoint.BeforeDelete, (current, ctx) => ctx.keep({ [field]: now() })); // changed, not removed
  }
}
```

- **The entity holds a handler list per lifecycle point** (`beforeQuery`, `beforeCreate`, `validate`, `afterCreate`, … `beforeCommit`, `afterCommit`), the contract's names. `entity.addHandler(LifecyclePoint.BeforeCreate, fn)` appends to it; an unknown point is an error at load.
- **The base hook methods run them.** Each operation calls its hook (`this.beforeCreate(record, ctx)`); the base `beforeCreate` runs the entity's handlers for that point, in the order they were added. A class that overrides a hook calls `super.beforeCreate(record, ctx)`, before or after its own work. An override that does not call `super` is an error when the hook runs, naming the class and the hook: the Features are never skipped silently.
- **What a handler may do depends on the point,** as the contract says:
  - `before…`: set values, but a Feature only its own fields (the attributes it contributed); refuse.
  - `validate`: refuse only (unique, immutable record). It runs on the record as every `before…` left it.
  - `beforeQuery`: narrow the read, never widen it.
  - `beforeDelete`: `ctx.keep(patch)` keeps the record, changed, instead of removing it (soft delete).
  - `beforeUpdate`, `beforeTransition`: `ctx.expect(attribute, value)` makes the write conditional (optimistic concurrency).
  - `after…`, `beforeCommit`: in the transaction; `afterCommit`: after it (the outbox, later).
- **A Feature may also add attributes** at load (`contributions`: `version`, `deactivatedAt`, the audit fields), before `initHooks`.
- **An application's own Feature** is registered in `configure(c)` and is given its entities the same way.

### The context

Every Entity Class method and every hook receives one argument for the call: the **context**, `ctx`. Nothing about a call is kept anywhere else: not on the Entity Class, not in a global.

```ts
type Context = {
  principal: Principal;        // who is calling: { id, name, roles }, from the Authenticator (a system principal for the seed)
  tx: Transaction;             // the transaction this call is part of
  log: Logger;                 // the application's logger, tagged with the correlation id, the principal, and the entity
  entity: string;              // the entity whose operation is running (another's, for a rule enforced across entities)
  operation: string;           // create, update, a transition, a code rule's method …
  input?: Record<string, unknown>;    // what the caller sent
  current?: Record<string, unknown>;  // the stored record, on an update, a transition, a removal
  app: Application;            // the application
};

type Transaction = {
  id: string;                                  // the correlation id, as in the log
  operations: TransactionOperation[];          // what it carried out so far, in order: { entity, operation, action, record, current, input, at }, changed()
  data(): TransactionData;                      // all of it as one JSON object: what the commit-time hooks receive
  records(entity: string): Promise<Rec[]>;     // reads, inside the transaction
  get(entity: string, id: string): Promise<Rec | undefined>;
  run(entity: string, operation: string, args): Promise<Rec>;  // a further change, in the same transaction, as the same principal
};
```

- **The engine makes the context once per request.** It does that after authentication, and hands it down: to the Entity Class's operation, to each rule's method, to the per-operation hooks, and to the transaction hooks.
- **A further change** (`ctx.tx.run`) takes a context of its own for its entity and operation, with the same principal, transaction and log.
- **The logger** (`ctx.log`) writes every line with the correlation id and the principal, so each line can be traced to who made the request and which request it was:

```
2026-10-17T10:35:49Z [ff709b77] INFO entity:ProjectAssignment principal=coord-1(projectCoordinator) assigned e2 to p1
```

### Wiring (dependency injection, kept simple)

The components are wired by one small container: a map of names to providers. No framework and no decorators: Node runs `app.ts` as it is, and decorators need a build step.

```ts
c.provide("store", (c) => createStore(c.get("config"), c.get("model")));   // a provider: how to make it
c.get("store");                                                              // made once, on first use
```

- **The runtime registers a default for each component:** `config`, `log`, `model`, `store`, `authenticator`, `authorizer`, `features`, `engine`, `api`.
- **The application's `configure(c)`** replaces any of them, or adds its own (`c.provide("payroll", …)`).
- **Each component gets what it needs from the container**, never creates it, so replacing the authenticator changes nothing else. The start-up order follows from what each needs.
- **Entity Classes are made the same way,** so `this.app` is given to them; what each call needs comes in its context.

That is all the container does. There are no scopes, no interfaces by token, and no automatic wiring by type.

## 3. How it starts

```mermaid
sequenceDiagram
  autonumber
  participant NPM as npm run mde:start
  participant APP as HRPrototype (Application)
  participant CFG as Config
  participant META as Meta
  participant ST as Store
  participant ENG as Engine
  participant API as HTTP API
  NPM->>APP: node app/backend/app.ts → Application.main(HRPrototype)
  APP->>APP: new HRPrototype() (the one instance)
  APP->>APP: container: the runtime's defaults, then configure(c)
  APP->>CFG: get("config"): .env over the environment, validated
  APP->>APP: get("log") (runtime.log, MDE_LOG_LEVEL)
  APP->>META: loadApplication(config.specs, { entityClasses })
  META->>META: read and validate the design; every code rule's method exists
  META-->>APP: model
  APP->>ST: get("store") (JSON, or PostgreSQL)
  APP->>APP: get("authenticator"), get("authorizer"), Features
  APP->>ENG: new Engine({ model, store, authorizer, features, entityClasses: one instance each })
  APP->>API: new HttpApi({ engine, authenticator, log, pages }).listen(config.webPort) (pages too, unless MDE_SERVE_PAGES=false)
  APP->>APP: onStart()
```

`mde:start` runs the application (`node app/backend/app.ts`): one process, serving the pages and the API on one port (unless `MDE_SERVE_PAGES=false`). The Workbench, when the application's runtime is not running, starts it in the same way, and never imports `app.ts` itself: it loads the design to show the model, and leaves the application's code to the application's process. `mde runtime` stays for an application without an `app.ts` (a bare `Application`).

## 4. A request through the components

```mermaid
sequenceDiagram
  autonumber
  participant UI as Page (data.ts)
  participant API as HTTP API
  participant AN as Authenticator
  participant AZ as Authorizer
  participant E as Engine
  participant ST as Store
  participant EC as Entity Class
  participant L as Logger
  UI->>API: POST /api/ProjectAssignment (credentials)
  API->>L: info → POST /api/ProjectAssignment
  API->>AN: authenticate(request)
  AN-->>API: principal { id, name, roles } (or 401)
  API->>E: create("ProjectAssignment", body, principal)
  E->>AZ: authorize(principal, ProjectAssignment.create, record)
  AZ-->>E: allowed (or 403, logged warn)
  E->>ST: begin
  E->>E: ctx = { principal, tx, log, entity, operation: create, input }
  E->>EC: create(input, ctx) (ProjectAssignment's class, or the base)
  EC->>EC: prepare, beforeCreate (hook)
  EC->>EC: validate (required values, references)
  EC->>EC: checkRules: conditions, unique, and code rules (this.assignmentCommitment)
  EC->>ST: ctx.tx.records(...), ctx.tx.get(...)
  EC->>ST: write: Features, put
  EC->>EC: afterCreate (hook)
  EC-->>E: record, or refuse(message)
  E->>ST: history; commit (or rollback)
  E->>L: debug: rules checked, record written
  E-->>API: record, or a refusal { code, message, rule }
  API->>L: info ← 201 (or warn: refused 422 rule=…)
  API-->>UI: 201 record, or the refusal
```

## 5. Transactions

Every change runs in a transaction, and a transaction may hold several operations: a use case's steps run as one, and an application may group its own (`app.transaction`). Either all of it is stored, or none of it. The engine owns the transaction; Entity Classes and the application take part through hooks.

### The hooks

| Hook | When | Inside the transaction? | May refuse? | For |
|---|---|---|---|---|
| `beforeTransaction(ctx)` | before it begins | no | yes: nothing has started ("not started") | early checks, reading another system before any lock is held |
| `beforeCreate`, `beforeUpdate`, … | before each operation's checks and write | yes | yes: the whole transaction rolls back | the one record being changed; may set its values |
| `afterCreate`, `afterUpdate`, … | after each operation's write | yes | yes | follow-up changes in the same transaction |
| `beforeCommit(data, ctx)` | after all its operations, before commit | yes | yes: rolls back | checks across everything the transaction changed (a total over several records, an invariant between two entities) |
| `afterCommit(data, ctx)` | after commit | no | no: it is stored | side effects: notify, call another system |
| `afterRollback(data, ctx, error)` | after rollback | no | no | cleanup, logging, compensating what `beforeTransaction` did outside |
| `afterTransaction(data, ctx, outcome)` | last, either way (`committed` or `rolledBack`) | no | no | observing: metrics, a log line per transaction |

The commit-time hooks receive the transaction's data first, as one plain JSON object (a copy: changing it changes nothing), then the context, `ctx`: the principal and the logger, and in `beforeCommit` the transaction itself (`ctx.tx`) for reads. `ctx.operation` is the use case, or the operation, that the transaction carries out.

```json
{ "id": "6251f02e", "operation": "Assign employee to project", "principal": { "id": "coord-1", "name": "coord-1", "roles": ["projectCoordinator"] },
  "operations": [
    { "entity": "ProjectAssignment", "operation": "create", "action": "create", "id": "a7…", "record": { "assigns": "e2", "belongsTo": "p1", "allocationPercent": 60 },
      "changed": ["assigns", "belongsTo", "allocationPercent"], "input": { … }, "at": "2026-10-17T10:35:49Z" },
    { "entity": "Employee", "operation": "update", "action": "update", "id": "e2", "record": { … }, "before": { … }, "changed": ["status"], "input": { … }, "at": "…" }
  ] }
```

The same object is what an event, a notification or an outbox carries (§12).

**Who gets them:**
- **The `Application`** gets every transaction's hooks, for application-wide behaviour. Only it gets `beforeTransaction`: before anything has changed, no entity is yet part of the transaction.
- **Each Entity Class** gets the other transaction hooks of the transactions that changed its entity, with the whole transaction's data.

All the hooks are empty by default.

**Rules for the hooks:**
- **Inside the transaction** (`beforeCommit`, `beforeCreate` and the other per-operation hooks), a hook reads and changes records only through the transaction (`ctx.tx.records`, `ctx.tx.get`, `ctx.tx.run`), so its changes are part of the transaction and are rolled back with it. It never calls another system: a rollback cannot undo that.
- **After the transaction** (`afterCommit`, `afterRollback`), a hook may call other systems, but never changes the outcome. A failure is logged at `error` and the transaction stays as it ended. Changing records here starts a new transaction of its own.
- **Order:** the Application's hook first, then each Entity Class's, in the order its entity first changed.

```ts
export class ProjectAssignment extends EntityClass {
  // Over everything the transaction changed: several assignments made together (a use case's
  // steps) must not, between them, take an employee past 100% on any day.
  async beforeCommit(data, ctx) {
    for (const employee of new Set(data.operations.filter((o) => o.entity === this.name).map((o) => o.record.assigns))) {
      const over = await this.firstDayOver100(employee, ctx);   // reads through ctx.tx: stateless
      if (over) this.refuse(`These assignments together would total ${over.total}% on ${over.day}.`);   // 422, no rule
    }
    await super.beforeCommit(data, ctx);
  }
  // Only once it is stored: tell the coordinator.
  async afterCommit(data, ctx) { await this.app.get("mailer").send(/* … */); await super.afterCommit(data, ctx); }
}

export class HRPrototype extends Application {
  async afterRollback(data, ctx, error) { ctx.log.warn(`rolled back ${ctx.operation}: ${error.message}`); await super.afterRollback(data, ctx, error); }
}
```

### A transaction, end to end

```mermaid
sequenceDiagram
  autonumber
  participant E as Engine
  participant APP as Application
  participant EC as Entity Classes
  participant ST as Store
  E->>APP: beforeTransaction(ctx)
  E->>ST: begin
  loop each operation (one, or a use case's steps)
    E->>EC: create / update / transition … (before…, validate, rules, write, after…)
  end
  E->>APP: beforeCommit(data, ctx)
  E->>EC: beforeCommit(data, ctx) (each changed entity's class)
  alt everything holds
    E->>ST: commit
    E->>APP: afterCommit(data, ctx)
    E->>EC: afterCommit(data, ctx)
  else a refusal, or an error
    E->>ST: rollback
    E->>APP: afterRollback(data, ctx, error)
    E->>EC: afterRollback(data, ctx, error)
  end
  E->>APP: afterTransaction(data, ctx, committed | rolledBack)
  E->>EC: afterTransaction(data, ctx, committed | rolledBack)
```

### Grouping operations

An application groups its own operations in one transaction with `app.transaction`:

```ts
await this.app.transaction(principal, async (ctx) => {
  const client = await ctx.tx.run("Client", "create", { name: "Northstar Studio" });
  await ctx.tx.run("Project", "create", { name: "Rollout", deliversWorkFor: client.id });
});   // both, or neither, as that principal; the hooks above run once for the whole
```

A transaction inside another joins it, as a savepoint: its failure undoes only its own changes, and the hooks run once, for the outermost. An Entity Class does not open a transaction of its own: whatever it does is already part of the transaction that called it. Each `ctx.tx.run` is authorized for the principal, as a request would be.

## 6. How an Entity Class is called

### From its own entity's operation

The coordinator assigns an employee to a project. `ProjectAssignment.create` enforces `assignment-commitment`, a `code` rule whose `method` is `assignmentCommitment`.

```mermaid
sequenceDiagram
  autonumber
  participant E as Engine
  participant B as EntityClass.create (the base)
  participant EC as ProjectAssignment (its overrides)
  participant ST as Store (in the transaction)
  E->>B: create(input, { entity: "ProjectAssignment", operation: "create" })
  B->>B: prepare
  B->>EC: this.beforeCreate(record, ctx) (hook, if overridden)
  B->>B: validate
  B->>B: checkRules: the rules ProjectAssignment.create enforces
  B->>EC: this.assignmentCommitment(record, ctx) (code rule, by its method's name)
  EC->>ST: ctx.tx.records("ProjectAssignment"), ctx.tx.get("Employee", record.assigns), ctx.tx.get("Project", record.belongsTo)
  ST-->>EC: records
  alt holds
    EC-->>B: true
    B->>ST: write: Features, put
    B->>EC: this.afterCreate(record, ctx) (hook, if overridden)
    B-->>E: record
  else broken
    EC-->>B: this.refuse("Allocation would total 101% on 2026-01-01")
    B-->>E: refusal: the operation's designed refusal (422 business-rule), rule assignment-commitment
    E->>ST: rollback
  end
```

### From another entity's operation

`Employee.update` enforces `assignment-commitment` too: new employment dates must not strand the employee's assignments. The rule is evaluated on ProjectAssignment, so the engine calls ProjectAssignment's Entity Class with the **Employee** record, and says so in the call:

```mermaid
sequenceDiagram
  autonumber
  participant E as Engine
  participant EC as ProjectAssignment (EntityClass)
  E->>EC: assignmentCommitment(employee, { entity: "Employee", operation: "update", input: patch, current })
  EC->>EC: ctx.entity is Employee: every assignment of this employee still within the new dates?
  EC-->>E: true, or this.refuse("These employment dates would invalidate an existing assignment.")
```

### Today and proposed

| | Today (`@ai-mde/runtime` 0.3.0) | Proposed |
|---|---|---|
| Who loads `app.ts` | the meta component, in the runtime and in the Workbench | the application starts itself; the Workbench never loads it |
| The Entity Class | a module of functions, given by `entityClasses`, called only for `code` rules | a class extending `EntityClass` that carries out the entity's operations; the base does it from the design, a custom class overrides rules' methods, hooks, or operations |
| Who is calling | a role named by the caller (`x-role`), seen only by the engine | `ctx.principal`, from the Authenticator, seen by every method and hook |
| Who does an entity's work | the engine | the Entity Class (the base by default), inside the engine's frame (transaction, authorization, history) |
| Reads | every record of the entity, to any role that may read it | restricted by the Authorizer, on every read path |
| An operation that is not create, read, update, delete or a transition | not runnable | a method of the same name |
| What it receives | `(record, input, context)` with `entity`, `operation`, `input`, `current`, `records`, `get` | `(record, ctx)`: `ctx` carries the principal, the transaction (reads, further changes), the logger, and what is running |
| Lookup and check | by `rule.method`; checked at load | the same |

## 7. Authentication and authorization

**Today:**
- **Authentication** is the role the caller names: the `x-role` header, trusted as sent. That's enough for a local prototype with a role picker, and nothing more.
- **Authorization** is the generated `authorization.json`: who may run each operation, with conditional grants by rule. The engine checks it for every operation.
- **The development bypass** (`x-mde-bypass-authorization: 1`) is honoured from any caller. Browsers on another origin cannot send it (CORS does not allow the header), but anything else can.

**Proposed:**
- `Authenticator` (`authenticate(request) → principal | refusal`) with the runtime's `DemoAuthenticator` as the default: a login against the seed's demo users, with the development password from `.env`, and a session cookie, from which it gives the principal. An application replaces it (in `configure(c)`) with sessions or an identity provider; the rest is unchanged, because everything after it sees only the principal (`ctx.principal`).
- `Authorizer` with the runtime's `GrantAuthorizer` (the generated grants). An application may add its own decisions (a record's owner), after the grants, never instead of them. Two questions:
  - `authorize(principal, operation, record) → allowed | reason`: may it run this operation on this record.
  - `restrict(principal, entity) → condition`: which records it may read. The engine applies it to every read (lists, a record by id, counts, a relationship followed, a rule's or a hook's `ctx.tx.records`), and `beforeQuery` may narrow it, never widen it.
- **The bypass** is honoured only from the Workbench: it forwards with a token the runtime gave it at start, not with a header any caller may send.
- Every refusal is logged at `warn` with the principal and the reason.

## 8. Logging

**Today:** one log (`app/logs/runtime.log`), levels `error`, `warn`, `info`, `debug` (`MDE_LOG_LEVEL`). Each request gets a correlation id, and a refusal is logged with its code and rule.

**Proposed:** a `Logger` object: `app.log` for the application, and `ctx.log` for a call, which is the same logger tagged with the call's correlation id and principal. It keeps the same levels and file. Each line carries the component (`http`, `engine`, `rules`, `entity:ProjectAssignment`, `app`), and, for a call, the correlation id and the principal. An application may send it elsewhere too, by providing its own `log` in `configure(c)`.

## 9. The lifecycle contract, realized

Each point of the [portable lifecycle contract](portable-application-lifecycle.md), and where the MDE runtime carries it out:

| Contract | MDE runtime |
|---|---|
| Initialize application | `Application.start()`: configuration, the model (validated; a `code` rule without its method stops it), the store, the components, HTTP (§3) |
| Mandatory read restriction | `Authorizer.restrict`, applied by the engine to every read |
| `beforeQuery`, `afterQuery` | `EntityClass.beforeQuery`, `afterQuery` (inside `get`, `list`) |
| `beforeCreate`, `beforeUpdate`, `beforeTransition`, `beforeDelete` | the `EntityClass` hooks, before the checks |
| Required fields, `validate` | `EntityClass.validate`, `checkRules` (the design's rules), then the entity's `validate` handlers (Features), on the record as the hooks left it |
| Conditional atomic write | `write`: the store's `UPDATE … WHERE version` (optimistic concurrency) |
| `afterCreate`, `afterUpdate`, `afterTransition`, `afterDelete` | the `EntityClass` hooks, in the transaction |
| Custom command | a method named for the operation, changing records through `ctx.tx.run` |
| `beforeTransaction` | `Application.beforeTransaction` |
| `beforeCommit`, `afterCommit`, `afterRollback`, `afterTransaction` | `Application`, then each changed entity's `EntityClass` (§5) |
| Business rule | a condition or `unique` rule in the design; a `code` rule's method on the `EntityClass` |
| Feature realization | at load, the entity loader calls each enabled Feature's `initHooks(entity, config)`, which adds its handlers to the entity's lists (§2, Features); the base hook methods run them, and an override calls `super` |
| Non-HTTP entry points | `app.transaction(principal, …)` and `ctx.tx.run`: the same engine, so the same authorization and checks |

## 10. Configuration

| Setting (`.env`) | Component | Today read by |
|---|---|---|
| `MDE_RUNTIME_PORT`, `MDE_RUNTIME_URL` | API (and the pages' `config.json`) | `mde runtime`, the Workbench, the pages' server |
| `MDE_PERSISTENCE`, `DB_*` | Store | `mde runtime` |
| `MDE_LOG_LEVEL` | Logger | `mde runtime` |
| `HOST`, `WEB_PORT`, `BASE_PATH` | the application: pages and API on one port | the pages' server |
| `MDE_SERVE_PAGES` (default `true`), `MDE_RUNTIME_ORIGINS` | the application: pages served or not; origins allowed when they are elsewhere | — |
| the application's own | `app.config` | — |

Proposed: `Config` reads them once, validates them (an unknown `MDE_PERSISTENCE` or log level is an error at start), and every component takes its settings from it.

## 11. Decisions

**Decided (2026-10-17):**
1. **The runtime package is a dependency of the application:** `@ai-mde/runtime` (`file:` while local, published later), installed by `mde:install`. `app.ts` imports `Application` and `EntityClass` from it.
2. **Authentication for the prototype is a login with development passwords.** A login page lists the demo users the seed defines (`$users`: name and role, one or more per role). The password is a fixed development one, set in `.env` (`MDE_DEV_PASSWORD`), never a real one. A successful login gives a session (a cookie), and the `DemoAuthenticator` turns the session into the principal. The caller no longer names its own role. It is still not production authentication: the application is loopback-only, and a real identity provider replaces the authenticator later (`configure(c)`).

3. **One process by default, configurable.** The application serves its built pages and the API on one port (`WEB_PORT`): one process to start and check, no CORS, and no `config.json` server, because the pages call the API on the same origin. `MDE_SERVE_PAGES=false` in `.env` turns the pages off, for pages hosted elsewhere (a CDN, another web server). The API then listens on `MDE_RUNTIME_PORT`, allows the origins in `MDE_RUNTIME_ORIGINS`, and the pages are told its address. In development, Vite's server serves the pages with hot reload and forwards `/api`, either way.

**Open:**
4. **Events and notifications: next, and needs design (§12).** Left out of this paper's components until then. Recommended: a simple event notification first (send an email to a person when something happens), built from what the Method already has; the full workflow component stays separate.

5. **Method.**
   - The Entity Class page, the `mde-runtime` stack and the Prototype Target would describe `Application` as the seed object, and Entity Classes as classes.
   - `app/backend/app.ts` becomes part of every application on the runtime.

## 12. To design: event notifications

The simple case: **when something happens, tell a person**, such as an email to the employee when they are assigned to a project. That is not a workflow (no steps, waits, or state of its own), and it should not need code.

**What the Method already has:**
- **Business Event** (requirements): a fact the business recognizes on its own, with what produces it (a use-case outcome), the facts it carries, and its consumers.
- **Notifications** (optional Feature): a committed business event notifies the people the requirements name, through the channels configured; a failed notification never undoes the change. There is no realization yet.
- **Outbox** (optional Feature): what is sent out is recorded in the same transaction as the change, and delivered after commit, with retries, never for a change that rolled back.
- **Workflow** (requirements): a durable process across interactions, actors and states. That is the heavier component, kept apart.

**A sketch, from requirement to delivery:**

```mermaid
flowchart LR
  BE["Business Event (requirements)<br/>Assignment Made<br/>produced by: Assign employee to project"] --> D["design: events + notifications<br/>on ProjectAssignment.create<br/>to: assigns → Employee.email<br/>channel: email, message"]
  D --> RT["runtime: in the transaction<br/>record the event and its messages (outbox)"]
  RT --> N["after commit: Notifier<br/>delivers, retries; dev: writes app/logs/mail/"]
```

```json
// design.json (sketch)
"events": {
  "assignment-made": { "realizes": "specs/requirements/events/assignment-made.md", "on": "ProjectAssignment.create", "facts": ["assigns", "belongsTo", "startDate", "allocationPercent"] }
},
"notifications": {
  "tell-the-employee": { "on": "assignment-made", "to": { "path": "assigns.email" }, "channel": "email",
    "subject": "You are assigned to {belongsTo.name}", "message": "From {startDate}, {allocationPercent}% of your time." }
}
```

**Questions to settle:**
1. **Who:** a path to a person's address (`assigns.email`), a role (every project coordinator), the principal, or several.
2. **When:** every `create`, or only when a condition holds (`when`, as a rule's); events from transitions (`Employee` left).
3. **What:** messages compiled from the requirements (the Business Event's facts), with placeholders; the language; how plain.
4. **How:** the channels (email first; in-app inbox later); in development, mail written to `app/logs/mail/` (or a local mail catcher) and never sent; in production, an SMTP setting in `.env`.
5. **Reliability:** the outbox from the start (recorded in the transaction, delivered after commit, retried), or best effort first.
6. **Where it lives:** a `Notifier` component in the container; `afterCommit` stays for what an entity's own code does; whether an event bus is needed at all, and when.
7. **Relation to workflow:** a notification never waits, branches or holds state. When it would need to, it is a workflow.

## 13. Order of work

1. **`Application` and `EntityClass` base classes in the runtime, with the container, `Config` and `Logger`.** The engine's per-entity work moves into the base `EntityClass`, in the contract's order (hooks before the checks), and the engine keeps the frame (authorization, transaction, refusals, history). The transaction hooks (`beforeTransaction`, `beforeCommit`, `afterCommit`, `afterRollback`, `afterTransaction`) come with them, and so does `app.transaction`. The Features move to `initHooks`: the entity loader gives each entity its handler lists, and the five Features add theirs . HR-prototype's `app.ts` extends `Application`, and its Entity Class becomes a class. `mde:start` runs the app.
   - **Done (2026-10-17):** the base `EntityClass` (`src/entity/`) with the lifecycle in the contract's order; the `Engine` class keeping the frame; the context, the transaction (`ctx.tx.run`, `engine.transaction`) and its hooks (`beforeCommit`, `afterCommit`, `afterRollback`, `afterTransaction`); Features by `initHooks`; a `Logger` class for `ctx.log`.
   - **Still to do:** `Application` (and with it `beforeTransaction`, `app.transaction`), the container, `Config`; HR-prototype's `app.ts` extending `Application`, its Entity Class a class, and `mde:start` running the app.
2. **`Authenticator` and `Authorizer` as components** behind the same behaviour, with the read restriction (`restrict`). The Workbench's bypass becomes a token.
3. **Event notifications**, next, once designed (§12).
4. **The Method text.**
