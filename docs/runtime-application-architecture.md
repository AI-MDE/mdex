---
type: architecture
title: The MDE runtime and the application
status: an overview of what is built (@omnibuilder/runtime 0.20.0, @omnibuilder/auth 0.3.0, @omnibuilder/help 0.1.0, @omnibuilder/pages 0.17.0) and what is proposed, each marked
date: 2026-12-09
---

# The MDE runtime and the application

The MDE runtime runs an application from its design, with no generated backend code. It loads the application's model, keeps its records, checks every change against the design's rules and the generated Authorization, authenticates who is calling, and serves one HTTP API that the application's pages, the Workbench and the scenarios all use. The application adds only what the design cannot say, in its Entity Classes.

This paper is the architectural overview: the components, how the runtime starts, how a request and a transaction flow through it, where the records and the users are kept, how the application's own code is called, how it is tested, and how it is configured. Each part is marked:

- **Built:** in `@omnibuilder/runtime` 0.20.0, `@omnibuilder/auth` 0.3.0, `@omnibuilder/help` 0.1.0 or `@omnibuilder/pages` 0.17.0, tested in their suites and in CI.
- **Partly built:** some of it is; the rest is said.
- **Proposed:** designed here, not built yet.

**To build an application, read [building-an-application.md](building-an-application.md) first:** what you write and what the framework does. This paper is how the runtime is made.

Related papers: the [portable lifecycle contract](portable-application-lifecycle.md), which says what must happen at each point on any stack (§19 maps it); [authentication and users](authentication.md); [case work](case-work.md); [process management](Process_Management_Architecture.md). The package's own [architecture.md](../packages/runtime/architecture.md) is the short version for someone changing its code.

## Contents

1. [The runtime in MDE](#1-the-runtime-in-mde)
2. [Architectural concepts](#2-architectural-concepts)
3. [Architecture](#3-architecture)
4. [Packages and code layout](#4-packages-and-code-layout)
5. [Components](#5-components)
6. [The model](#6-the-model)
7. [The engine and the Entity Classes](#7-the-engine-and-the-entity-classes)
8. [Features](#8-features)
9. [The context and transactions](#9-the-context-and-transactions)
10. [Storage](#10-storage)
11. [Authentication, users and authorization](#11-authentication-users-and-authorization)
12. [The HTTP API](#12-the-http-api)
13. [How it starts](#13-how-it-starts)
14. [Interactions](#14-interactions)
15. [Logging](#15-logging)
16. [Configuration](#16-configuration)
17. [Testing](#17-testing)
18. [The Workbench and the runtime](#18-the-workbench-and-the-runtime)
19. [The lifecycle contract, realized](#19-the-lifecycle-contract-realized)
20. [The application's own code](#20-the-applications-own-code)
21. [Design patterns](#21-design-patterns)
22. [Other stacks](#22-other-stacks)
23. [Decisions](#23-decisions)
24. [Proposed](#24-proposed)
25. [Status and order of work](#25-status-and-order-of-work)

## 1. The runtime in MDE

```mermaid
flowchart LR
  REQ[[specs/requirements<br/>what the business needs]] -- compiled by the AI --> DES[[specs/design<br/>design.json per capability<br/>authorization.json, catalog.json]]
  METHOD[[method/<br/>schema, Feature catalog]] -.-> DES
  DES --> RT["MDE runtime<br/>@omnibuilder/runtime"]
  CODE[[app/backend/app.ts<br/>Entity Classes]] --> RT
  RT <--> STORE[(app/data/data.json<br/>or the app's PostgreSQL)]
  PAGES["the application's pages<br/>app/frontend"] -- HTTP --> RT
  WB["the Workbench"] -- HTTP (forwards) --> RT
  SC["scenarios<br/>mdex-scenarios"] -- HTTP, own store --> RT
  RT --> LOG[[app/logs/runtime.log]]
```

- **The design is the source.** The runtime reads `specs/design/` alone: each capability's `design.json` (entities, rules, operations, use cases, pages), `authorization.json` and `catalog.json`. The meaning of the requirements (titles, descriptions, business types, rule wording and conditions, use case steps, role titles) is compiled into the design, so no requirement is read at run time. An application from before the complete design is still read from its requirements (§6).
- **The application's code is small.** `app/backend/app.ts` gives the Entity Classes: the functions of `code` rules and the methods of custom operations (§20).
- **One API for every client.** The application's pages, the Workbench and the scenarios all call the same routes (§12), so they see the same data and the same refusals.

## 2. Architectural concepts

The ideas the runtime is built on, each with where it shows:

| Concept | What it means here | Where |
|---|---|---|
| **Model-driven, interpreted** | The application runs from its design, read at start and interpreted on every call; no backend code is generated from it. Changing the design changes the running application. | §6, §7 |
| **One source of truth** | The design is the only source the runtime reads; the requirements' meaning is compiled into it, and the checks prove the two agree. | §1, §6 |
| **Convention over code** | What the design can say (a condition, a `unique` rule, a Feature, a transition) needs no code; only what it cannot say is an Entity Class's. | §7, §20 |
| **Frame and work (inversion of control)** | The engine owns the frame of every call (authorization, the transaction, refusals, history) and calls the Entity Class for the work. Application code never calls the frame; the frame calls it, so no code can skip it. | §7 |
| **Layered, with ports and adapters** | HTTP → authentication → engine → Entity Classes and Features → store; each layer depends only on those below, and the edges are interfaces with adapters behind them (a store, an authenticator, a user store, an HTTP framework). | §3, §4 |
| **Open for extension, closed for modification** | An application extends the base (hooks that call `super`, its own Feature, a replaced component) and never edits the runtime; a Feature extends an entity without the entity knowing it. | §7, §8, §20 |
| **Cross-cutting concerns as Features** | Auditing, concurrency, soft delete, immutability, users: each one Feature, attached to the entities that apply it, at load, by configuration. | §8 |
| **One transaction per unit of work** | A request, a use case, a custom operation: all of it is stored or none of it; nested work joins as a savepoint. | §9 |
| **Stateless application code** | One Entity Class instance per entity, shared by every request: it keeps nothing between calls, and everything about a call is in its context. | §7, §9 |
| **Explicit context** | Who is calling, the transaction, the logger and what is running travel in one context object, passed down, never read from a global. | §9 |
| **One enforcement point** | The API authenticates; the engine authorizes every operation, whatever calls it (HTTP, a use case, `ctx.tx.run`, the seed). | §11 |
| **Fail fast at load** | An invalid design, a missing method, an unknown setting or a missing table stops the start, naming each problem; nothing fails later for a reason known at start. | §6, §16 |
| **Refusals as data** | A refusal is a designed outcome with a status, a fixed code and the rule it names, not an exception text; a fault is something else, and is logged. | §7 |
| **Optimistic concurrency** | A write carries the version it read and is refused when someone wrote first; no locks are held across requests. | §8, §10 |
| **Idempotent start** | The seed loads once; the users are reconciled with the records on every start; running twice changes nothing. | §10, §11 |
| **One API for every client** | The pages, the Workbench and the scenarios call the same routes, so they see the same data and the same refusals. | §12 |
| **Portability by contract** | The lifecycle contract says what must happen at each point on any stack; the runtime is one realization, and a NestJS backend another. | §19, §22 |
| **Testable from the model** | Scenarios are written in phrases driven by the model, run on an empty store each, and their coverage is measured against the model. | §17 |

## 3. Architecture

### Layers, ports and adapters

```mermaid
flowchart TB
  subgraph Clients
    PAGES[Application pages]
    WB[Workbench]
    SC[Scenarios / mdex-scenarios]
  end
  subgraph Inbound["Inbound adapters"]
    HTTP["HTTP API<br/>HttpApi · createRoutes"]
    AUTHR["/auth routes<br/>NodeAuthRoutes"]
  end
  subgraph Core["Runtime core"]
    RA["RuntimeAuth<br/>(Authenticator port)"]
    ENG["Engine<br/>the frame"]
    RB[RuleBook]
    AZ["Authorizer<br/>GrantAuthorizer"]
    EC["EntityClass<br/>base + application's"]
    FR["FeatureRegistry<br/>Features"]
    MODEL["Model<br/>loadApplication"]
  end
  subgraph Outbound["Outbound ports and adapters"]
    STOREP{{"Store port"}}
    JS[JsonStore]
    PG[PostgresStore]
    USP{{"UserStore port"}}
    RUS[RuntimeUserStore]
  end
  subgraph Resources
    FILE[(data.json)]
    DB[(PostgreSQL)]
    DESIGN[[specs/design]]
    APPTS[[app/backend/app.ts]]
  end
  PAGES & WB & SC --> HTTP
  PAGES --> AUTHR
  HTTP --> RA --> ENG
  AUTHR --> RA
  ENG --> AZ
  ENG --> EC --> RB
  EC --> FR
  ENG --> STOREP
  RA --> USP
  FR -- user-account --> USP
  USP --> RUS --> STOREP
  STOREP --> JS --> FILE
  STOREP --> PG --> DB
  MODEL --> DESIGN & APPTS
  ENG -. model .-> MODEL
```

- **Inbound adapters** turn a request into a call: the HTTP API (on `node:http`; the Workbench composes its own routes in front), the `/auth` routes.
- **The core** knows nothing of HTTP or of where the records are: it sees a caller, a model, and the store and user store ports.
- **Outbound adapters** keep the records (`JsonStore`, `PostgresStore`) and the users (`RuntimeUserStore` over the store; on another stack `PgUserStore` or `MemoryUserStore`).
- **What the application gives** is the design (read by the model) and its Entity Classes (loaded with the model, called by the engine).

### Deployment

```mermaid
flowchart LR
  subgraph Dev["Developer machine (loopback)"]
    subgraph P1["Workbench process (mde workbench)"]
      WBS[Workbench server]
    end
    subgraph P2["Runtime process (mde runtime / mde:start)"]
      RTS["runtime :MDE_RUNTIME_PORT<br/>app.ts loaded here"]
    end
    subgraph P3["Pages process (Vite, WEB_PORT)"]
      VITE[the application's pages]
    end
    FILES[("app/data/data.json<br/>app/logs/runtime.log<br/>.runtime-token")]
    PGDB[(PostgreSQL, when MDE_PERSISTENCE=postgres)]
  end
  BROWSER[Browser] --> VITE
  BROWSER -- API calls, session cookie --> RTS
  BROWSER --> WBS
  WBS -- forwards record requests, bypass token --> RTS
  WBS -. starts when not running .-> RTS
  RTS --> FILES
  RTS --> PGDB
```

**One process per application, on one port** ([start-without-building.md](start-without-building.md), built 2026-10-21). The runtime serves the application's API, its own routes and **its pages**, `app/frontend/`: in development through Vite running inside the runtime (hot reload, nothing built), in production the built files (built at start when missing or stale). The pages call their own origin, so there is no runtime address to look up and no cross-origin request. Besides it, in development, only the **Workbench**, the developer's tool, on its own port: it is not part of the application and is never deployed with it.

| Process | Port (HR-Prototypex) | What it is |
|---|---|---|
| **The application** (`mde:start`, `mde runtime`) | `MDE_RUNTIME_PORT` (3093) | the runtime: the API, the application's own routes (`Application.handleRequest`), its pages, its records and its log |
| **The Workbench** (`mde workbench`), development only | `MDE_WORKBENCH_PORT` (3099) | the developer's tool, for several projects; a client of the application's runtime |

Before 2026-10-21 the pages had a server of their own (Vite in development, a small server for the built pages), on a second port, and asked a `config.json` where the runtime was. `MDE_SERVE_PAGES=false` still turns the pages off, for pages hosted elsewhere, which then call the runtime across origins (`MDE_RUNTIME_ORIGINS`).

## 4. Packages and code layout

The runtime lives in the `mdex` repository, beside the applications that run on it:

```text
mdex/
  packages/runtime/   @omnibuilder/runtime   the runtime                                    (to be published)
  packages/auth/      @omnibuilder/auth      authentication and users, any stack            (to be published)
  packages/help/      @omnibuilder/help      online help: the user guide beside the page   (to be published)
  packages/pages/     @omnibuilder/pages     the pages: drawn from the model by convention, designed, extended (to be published)
  apps/hr-prototypex/                   an application on the runtime, with pages of its own
  apps/pages-demo/                      the framework's demo: hr-runtime's design, its pages all the framework's, with panel types of its own
  docs/                                 these papers
  .github/workflows/                    CI: install, build and test every package on each push to main
```

None is on npm yet: the tools and the applications use them by path (`file:`), so a deployment that clones only one repository must bring `mdex` beside it (the `mde` repository's `render.yaml` does).

The tools (`mde` CLI and the Workbench, in the `mde` repository) depend on `@omnibuilder/runtime` (`file:../../mdex/packages/runtime` while local). An application depends on it too, installed by its `mde:install`.

**The runtime's source** (`packages/runtime/src/`), by layer. Each layer depends only on those below it:

```text
App       app/        Application (the composition root), Container (components, adapter plugins), Config
HTTP      http/       HttpApi, routes.ts (the API), EventRoutes, RuntimeHelp, server.ts
Auth      auth/       RuntimeAuth, RuntimeUserStore, UserAccountMappings, UserAccountReconciler
Events    events/     business events: catalog, recorder, outbox, subscriptions, dispatcher, consumers
Work      work/       the concepts work-items and comments contribute: their Entity Classes, Target, MyWork
Process   process/    ProcessEngine: the port a BPMN adapter implements (no adapter on this line: process mode is on hold, §25)
Engine    engine/     Engine (the frame), RuleBook (the rules), Authorizer, Caller, the seed
Entity    entity/     EntityClass (an entity's work), EntityClassFactory, Context, Transaction, LifecycleHandlers, Query
Features  features/   Feature, FeatureRegistry, the Features the runtime realizes
Store     store/      Store (the port), JsonStore, PostgresStore
Meta      meta/       the model: loadApplication, loadModel, conditions, the runtime schemas (schemas/), the UI definition (ui.json), the page catalog
Runner    runner/     AppRunner: the mdex-app command (start, status, stop, restart, build, verify)
Starter   starter/    Starter: a new application's files (mde init --stack mde-runtime)
Contracts contracts/  the errors every layer shares (RuntimeError and its refusals), importing nothing
Services  services/   Logger and its sinks, logging, environment
Testing   testing/    the scenario runner, its steps, the browser layer, coverage
```

**Import boundaries.** Code outside the package imports only its exports, each a folder's `index.ts`:

| Import | What |
|---|---|
| `@omnibuilder/runtime` | what an application's own code extends and uses: `Application`, `EntityClass`, `Context`, `Feature`, `LifecyclePoint`, `RuntimeError`, `SYSTEM`, `GrantAuthorizer`, `BusinessEvents`, the work-item classes (`WorkItemClass` …), `EntityClassFactory`, the `ProcessEngine` and `AdapterPlugin` types |
| `@omnibuilder/runtime/app` | `Application`, `Component`, `Container`, `Config` |
| `@omnibuilder/runtime/events` | the business events' parts, to replace or test one |
| `@omnibuilder/runtime/work` | the work-item concepts' classes, `Target`, `MyWork` |
| `@omnibuilder/runtime/meta` | `loadApplication`, `loadModel`, the rule conditions, `ModelError` |
| `@omnibuilder/runtime/engine` | `Engine`, `createEngine`, `loadSeed`, `authorizationDecision` |
| `@omnibuilder/runtime/store` | `createStore`, `JsonStore`, `PostgresStore`, `runtimeEnvironmentOf` |
| `@omnibuilder/runtime/auth` | `RuntimeAuth`, `RuntimeUserStore`, `UserAccountMappings`, `UserAccountReconciler` |
| `@omnibuilder/runtime/api` | `createRoutes` |
| `@omnibuilder/runtime/server` | `startRuntime` |
| `@omnibuilder/runtime/testing` | `runScenarios`; the `mdex-scenarios` command |
| `@omnibuilder/runtime/catalog` | `PageCatalog`: links resolved to pages by entity and function |
| `@omnibuilder/runtime/schemas/*` | the runtime schemas, the JSON Schemas of `/meta`'s parts |
| the `mdex-app` command | the App Runner: `start`, `status`, `stop`, `restart`, `build`, `verify` for the application in the current folder |
| `@omnibuilder/runtime/json-schema`, `/model-types` | the JSON Schema validator; the model's types |

`@omnibuilder/auth` exports its core (`.`), `/node` (the `node:http` adapter), `/nest` (the NestJS adapter) and `/pg` (a PostgreSQL user store) ([authentication.md](authentication.md)). `@omnibuilder/help` exports its core, `/node`, `/nest` and `/react` (the panel) ([online-help.md](online-help.md)). `@omnibuilder/pages` exports `/runtime` (the model from `/model`, the profile and dashboard pages, the source over the API, the `Extensions` registry: no React) and `/react` (`RuntimeApp`, `Page`), with `page.css` ([building-an-application.md](building-an-application.md)).

**Code style.** Classes with one responsibility each, one class or interface per file named after it; named constants used as enums (`LifecyclePoint.BeforeCreate`), since the code runs with its types stripped and a TypeScript `enum` is not erasable; no decorators, for the same reason; template-method hooks that an override extends with `super`.

## 5. Components

| Component | Responsibility | Today | Status |
|---|---|---|---|
| **Model (Meta)** | the application's model, from the design, validated | `loadApplication` (§6) | Built |
| **Engine** | the frame around every read and change: authorization, the transaction, refusals, history | `Engine` (§7) | Built |
| **Entity Classes** | an entity's work: its operations from the design; rules and custom operations in code | `EntityClass`, the application's subclasses (§7, §20) | Built |
| **Entity factory** | makes each entity's Entity Class (the application's, a contributed concept's, or the base) and installs its Features; an override must complete the base lifecycle | `EntityClassFactory` (`DefaultEntityClassFactory`), a replaceable component | Built (0.8) |
| **Features** | the optional Features the runtime realizes, attached to entities at load | `FeatureRegistry` (§8) | Built |
| **Store** | the records, the history and the runtime's documents, in transactions | `JsonStore`, `PostgresStore` (§10) | Built |
| **Authentication** | who is calling: a principal from the request | `RuntimeAuth` over `@omnibuilder/auth` (§11) | Built |
| **Users** | the people who log in, linked to the records that are people | `RuntimeUserStore`, the `user-account` Feature (§11) | Built |
| **Authorization** | may this principal run this operation on this record; which records may it read | `Authorizer`: `GrantAuthorizer`, the grants and own-records-only (§11) | Built |
| **HTTP API** | `/api/<entity>`, `/auth`, `/model`, `/use-cases`, `/history`, `/health` | `HttpApi`, `createRoutes` (§12) | Built |
| **Logging** | one log per application, levels, a correlation id per request | `Logger` with the application's sink (§15) | Built |
| **Configuration** | the settings, typed and validated once | `Config` (§16) | Built |
| **Testing** | the application's scenarios against its runtime, and what they cover | `runScenarios`, `mdex-scenarios` (§17) | Built |
| **Application** | the seed object: builds and holds the components; the application extends it | `Application`, its `Container` (§13) | Built |
| **Adapters** | a replaceable implementation of a capability (a store, an outbox, a mail sender), registered by id and chosen explicitly | `Container.registerPlugin`, `selectPlugin`, `MDE_ADAPTERS` (§13) | Built (0.8) |
| **Business events** | record each declared event in the transaction that produced it; deliver it to its consumers after commit | `BusinessEvents`, with the outbox and the consumers as replaceable components ([business-events.md](business-events.md)) | Built: handler and webhook consumers (0.6) |
| **Work items** | the concepts `work-items` and `comments` contribute: a hierarchy of work, typed assignments, links, comments, "my work" | `src/work/` ([case-work.md](case-work.md)) | Built (0.7) |
| **Online help** | the user guide's section beside each page, with what the design says of the page for the caller | `RuntimeHelp` over `@omnibuilder/help` ([online-help.md](online-help.md)) | Built (0.8) |
| **Process engine** | runs BPMN processes on work items | `ProcessEngine` port, `Component.ProcessEngine` ([Process_Management_Architecture.md](Process_Management_Architecture.md)) | Port only; no adapter |
| **Notifications** | when something happens, tell a person: a consumer of business events | (§24) | Proposed |
| **List search** | a list searched by field (`status:open`), sorted in the same box | ([list-search.md](list-search.md)) | Proposed |

```mermaid
flowchart TB
  ENV[[.env]] --> SRV
  DESIGN[[specs/design]] --> META
  APPTS[[app/backend/app.ts]] --> META
  subgraph SRV["Application (its Container)"]
    direction TB
    API[HTTP API<br/>createRoutes]
    AUTH[RuntimeAuth<br/>@omnibuilder/auth]
    ENG[Engine]
    RB[RuleBook]
    EC[Entity Classes]
    FEAT[Features]
    META[Model]
    STORE[(Store)]
    USERS[RuntimeUserStore]
    LOG[Logger]
  end
  API --> AUTH
  AUTH --> USERS
  API --> ENG
  ENG --> EC
  ENG --> RB
  EC --> FEAT
  FEAT -- user-account --> USERS
  ENG --> STORE
  USERS --> STORE
  ENG -. model .-> META
  LOG -.- API & ENG & EC
```

**The API authenticates; the engine authorizes.** Whatever calls the engine (HTTP, a use case's steps, an Entity Class through `ctx.tx.run`, the seed as the system) goes through the same authorization and the same checks.

## 6. The model

*Built.* `loadApplication(specsDir)` (`meta/load.ts`) gives the application's model, wherever and however it is kept; clients never read the design files themselves.

**From the design** (`meta/model.ts`), when the application has one:
- each capability's `specs/design/capabilities/*/design.json`, validated against the Method's schema (`method/metamodel/design/capability-design.schema.json`, from the application's Method copy, else the tools');
- `specs/design/authorization.json`: the roles with their titles, and the grants per entity and operation;
- `specs/design/catalog.json`: the Features every entity and the application apply by default, with their parameters.

An invalid design does not load: a `ModelError` lists every problem, by file.

**What the model holds:**
- **entities:** attributes (business type, storage column, required, generated, read-only), the key, references and the relationships they imply on the other side (`meta/relationships.ts`), the label (`display`), states and transitions, the Features applied and which the runtime realizes (`realization`), the Authorization table, the rules enforced, and the operations;
- **rules**, by id: kind (precondition, constraint, unique, code), condition, message, and where enforced;
- **use cases** (title, goal, steps, actors, invoked operations), **pages** (route, kind, entity, roles, fields, actions, a dashboard's measures), **roles**, **capabilities**.

**Operations.** Each operation of an entity's design becomes an operation of the model with an `action`:

| In the design | In the model | Carried out by |
|---|---|---|
| `create`, `update`, `delete` | `create`, `update`, `delete` | the base `EntityClass` |
| `read` | `get` and `list` | the base `EntityClass` |
| an operation named by a transition of `states` (`submit`, or `approve` split into `approveByManager`, `approveByClient`) | `transition` | the base `EntityClass` (from-state check) |
| anything else (`assignSkill`, `recalculate`) | `method`: a **custom operation** | the Entity Class's method of the same name (§7) |

Every operation keeps its title, description, enforced rules and their designed refusals.

**Entity Classes** are loaded with the model: from `app/backend/app.ts`'s `entityClasses` export (an older application may keep `app/classes/<Entity>.ts`). The model does not load when a `code` rule's method, or a custom operation's method, is missing from its entity's class, or when `entityClasses` names an entity the design does not have.

**Feature ids** are canonical: an alias (`versioning`) becomes its Feature's id (`optimistic-concurrency`) by the Method's catalog. The application-wide Features and the entity defaults come from `catalog.json`.

**Before the complete design.** An application with no design yet is read from its requirements (`meta/requirements/`: the entity and use case Markdown), until it is designed. This path is kept for older applications and is not where new work goes.

**Served** at `GET /model` (the entities, as the clients need them), `GET /use-cases` and `GET /capabilities`.

## 7. The engine and the Entity Classes

*Built.* **The engine keeps the frame; the Entity Class does the entity's work.** Every entity has an Entity Class: the application's, if it gives one, else the base `EntityClass`, which carries out each operation from the design alone. The runtime makes one instance per entity when the engine is made.

**What stays in the engine** (`engine/Engine.ts`), around every Entity Class, so no override can skip it:
- the transaction: begin, commit, rollback, savepoints, and the commit-time hooks (§9);
- authorization, before the Entity Class is called (§11);
- turning a refusal into its designed status, code and rule;
- history, when the entity's audit trail asks for it;
- reference labels (`labels`, `businessLabel`).

**The base `EntityClass`** (`entity/EntityClass.ts`), operation by operation, in the [lifecycle contract](portable-application-lifecycle.md)'s order:

| Operation | Steps |
|---|---|
| `create(input, ctx)` | `prepare` (the design's attributes, defaults, the state's initial value, a generated key) → `beforeCreate` → `validate` (required values; each value of its designed type; references; the Features' `validate` handlers) → the key not in use → `checkRules` → `write` → `afterCreate` |
| `update(current, patch, ctx)` | `merge` (only designed attributes; never a read-only one or the key) → `beforeUpdate` → `validate` (the values that changed) → `checkRules` → the state moved only as a transition named by this operation allows → `write` (conditional when a Feature expects a version) → `afterUpdate` |
| `transition(name, current, ctx)` | the from-state check → the new state → `beforeTransition` → `validate` → the transition's rules on the record as it is, the constraints as it will be → `write` → `afterTransition` |
| `delete(current, ctx)` | `beforeDelete` → kept instead (soft delete: changed, not removed) or the referenced-by check and the removal → `afterDelete` |
| `get(id, ctx)`, `list(filters, ctx)` | `beforeQuery` (a Feature may narrow the read) → the store → `afterQuery` |
| `custom(name, current, args, ctx)` | an operation the design gives by what it sets (`set`) and creates (`create`), each through `ctx.tx.run`, so each is authorized for the caller as its own operation. The design schema has no `set`/`create` yet, so no design reaches it today |

A hook may change the record before the write; it can never waive a check. `validate` and `checkRules` run on the record as the hooks left it.

**Values and the state.** A value is of its attribute's designed type: a number (a number sent as text, `"60"`, is stored as one), a boolean, a date (`YYYY-MM-DD`), a date and time, one of an enum's values; otherwise `400`. On an update only the values that changed are checked, so a record stored before a check existed can still be edited. The state attribute moves only as the design's transitions say: by a transition's operation, or by an update where the design names the update as the transition (`created` → `completed` by `update`); any other move is `400`.

**Rules** (`engine/RuleBook.ts`). A rule is designed once, on the entity it is evaluated on; an operation of another entity may enforce it too (an employee's new dates must not strand their assignments). By kind:
- `precondition`: its `when` must hold, for the operations that enforce it;
- `constraint`: on every change, when its `when` holds (always, without one), none of its `forbid` may;
- `unique`: on every change, no other record has the same values of its `attributes`;
- `code`: the Entity Class's method (`method`) decides, for the operations that enforce it, `(record, ctx)`, returning `true` or refusing. A `code` rule with no method does not load: nothing would enforce it.

Only a `code` rule may be enforced by another entity's operation: a condition is about the records of the entity it is designed on, and another entity's record does not have its attributes. The method gets the enforcing entity's record, and `ctx.entity` names that entity. A design that has another entity enforce a condition does not load.

Conditions (`meta/conditions.ts`): `present`, `absent`, `equals`, `notEquals`, `in`, `notIn`, `less`, `atMost`, `greater`, `atLeast`, against a value or another attribute.

**Refusals** (`engine/errors.ts`, the standard-errors Feature). A refusal is a `RuntimeError` with its status and fixed code: `400 invalid-input`, `401 unauthenticated`, `403 forbidden`, `404 not-found`, `409 conflict` or `duplicate`, `413` (a body too large), `422 business-rule` naming the rule. A broken rule refuses with what the operation's design gives for it. Anything else thrown is a fault: `500`, a generic message, and the details in the log.

**Custom operations.** An operation that is neither CRUD nor a transition has no default: the application's Entity Class carries it out, as a method of the same name, which the AI generates from the design ([Entity Class](https://github.com/AI-MDE/mde/blob/main/method/metamodel/design/entity-class.md)):

An example (HR-Prototypex's classes are in its `app/backend/`):

```ts
// app/backend/Employee.ts
export class Employee extends EntityClass {
  async assignSkill(record, ctx) {                       // POST /api/Employee/assignSkill { id, skill, level }
    if (!ctx.input.skill) this.refuse("Choose the skill to assign.");
    await ctx.tx.run("EmployeeSkill", "create", { data: { employee: record.id, skill: ctx.input.skill, level: ctx.input.level } });
    return ctx.tx.run("Employee", "update", { id: record.id, data: { lastReviewedAt: new Date().toISOString() } });
  }
}
```

- The engine authorizes the operation by its own name, loads the record the body's `id` names (none for an operation that makes records rather than changing one), checks the rules the operation's design enforces, and calls the method `(record, ctx)` with the inputs in `ctx.input`.
- The method changes records only through `ctx.tx.run`, so each change is authorized, checked, audited and hooked as its own operation, and all of them are one transaction: a refused step undoes the whole operation.
- A custom operation whose method is missing stops the model from loading (§6).

**What an application's class may override, in order of preference:**
1. **Nothing.** Say it in the design: a condition, a `unique` rule, a Feature.
2. **A `code` rule's method,** for a rule no condition can say.
3. **A hook** (`beforeCreate`, `afterUpdate`, a transaction hook), for behaviour around an operation; it calls `super`.
4. **An operation itself** (`create`, `update` …), only when the hooks cannot say it; it calls `super.create(...)`, so the rules, the Features and the write still happen.
5. **A custom operation's method:** required, as above.

**An Entity Class is stateless.** Its only fields are what it is given when it is made (`engine`, `entity`); everything about a call comes in `ctx`. That makes one shared instance safe under simultaneous requests.

| Member | What it gives |
|---|---|
| `create`, `update`, `transition`, `delete`, `get`, `list`, `custom` | the entity's operations, from the design |
| `prepare`, `merge`, `validate`, `checkRules`, `write`, `assertReference`, `assertUnreferenced` | the steps, for an override to call |
| `beforeQuery` … `afterDelete`, `validate` | the operation hooks; the base runs the Features' handlers |
| `beforeCommit`, `afterCommit`, `afterRollback`, `afterTransaction` | the transaction hooks (§9) |
| `addHandler(point, fn)` | how a Feature attaches, at load |
| `refuse(message)` | throws the refusal the rule being checked is designed with; outside a rule, `422 business-rule` |
| `engine`, `entity`, `name`, `key` | given when it is made |

**A hook override that does not call `super`** is an error when the hook runs, naming the class and the hook: the Features' handlers are never skipped silently.

**The older form.** An Entity Class given as a module of functions (`FunctionModuleEntityClass`) still loads: each function is called `(record, input, context)`, with `context.records` and `context.get` for reads.

## 8. Features

*Built.* A Feature takes part in an entity's lifecycle by adding handlers to it, once, when the engine is made; nothing is looked up per call.

```ts
// runtime: when the engine is made, for each entity
for (const { feature, config } of features.enabledFor(entity)) feature.initHooks(entityClass, config);

export class SoftDeleteFeature extends Feature {
  contributions(entity, config) { return { attributes: { [config.field || "deactivatedAt"]: { type: "datetime", readOnly: true, … } } }; }
  initHooks(entity, config) {
    const field = config.field || "deactivatedAt";
    entity.addHandler(LifecyclePoint.BeforeQuery, (query) => { if (query.kind === "list") query.where((r) => !r[field]); });
    entity.addHandler(LifecyclePoint.BeforeDelete, (current, ctx) => ctx.keep({ [field]: now() }));
  }
}
```

- **`contributions(entity, config)`**, when the model loads: the attributes the Feature adds (`version`, `deactivatedAt`, the audit fields), so the store, the API and the pages know them like any designed attribute.
- **`initHooks(entityClass, config)`**, when the engine is made: the handlers it adds at each lifecycle point. The base hook methods run them, after the application's override has done its work and called `super`.
- **What a handler may do depends on its point:** `before…` may set the Feature's own attributes and refuse; `validate` may only refuse; `beforeQuery` may only narrow a read; `beforeDelete` may keep the record (`ctx.keep`); `beforeUpdate` and `beforeTransition` may make the write conditional (`ctx.expect`); `after…` run in the transaction.

**What the runtime realizes** (the Method's optional Features, `method/optional-features/`):

| Feature | Realized by |
|---|---|
| `audit-trail` | `AuditFeature`: created and updated, when and by whom; history to the store when the design asks |
| `optimistic-concurrency` | `OptimisticConcurrencyFeature`: `version`, compared and incremented in one step; a stale write is `409` |
| `soft-delete` | `SoftDeleteFeature`: `deactivatedAt`; lists leave it out; reads by id still see it |
| `immutable-record` | `ImmutableRecordFeature`: no change after creation |
| `unique` (a design word) | `UniqueFeature` |
| `user-account` | `UserAccountFeature`: each record that is a person gets its user (§11) |
| `own-records-only` | `GrantAuthorizer` (§11) |
| `state-machine`, `aggregate-transaction`, `role-based-access`, `standard-errors`, `partial-update`, `restricted-delete`, `last-write-wins`, `storage-naming`, `foreign-key-indexes` | the engine itself |

Any other Feature an entity applies is **not realized**, and the model says so (`realization.notRealized`), so a client or a check can tell. Not realized today: pagination, search, single-primary, own-records-only, the collaboration Features, and the rest of the data Features.

## 9. The context and transactions

*Built, except where marked.*

**The context.** Every Entity Class method, hook and Feature handler receives one argument for the call, `ctx` (`entity/Context.ts`). Nothing about a call is kept anywhere else.

```ts
class Context {
  principal: Principal;   // who is calling: { id, name, roles, email?, records? } (§11); the system for the seed
  tx: Transaction;        // the transaction the call is part of
  log: Logger;            // tagged with the correlation id and the principal
  entity: string;         // the entity whose operation is running (another's, for a rule enforced across entities)
  operation: string;      // create, update, a transition, a custom operation, a code rule's operation
  input: Rec;             // what the caller sent
  current?: Rec;          // the stored record, on an update, a transition, a delete
  keep(patch); expect(attribute, value);   // for Features: keep instead of delete; write only if still so
}

class Transaction {
  id: string;
  operation: string;                       // the use case, or the operation, it carries out
  principal: Principal;
  operations: TransactionOperation[];      // what it carried out so far, in order
  records(entity), get(entity, id);        // reads, inside the transaction
  run(entity, operation, args);            // a further change, in it, as the same principal, authorized as a request
  data(): TransactionData;                 // all of it as one JSON object (a copy)
}
```

**A transaction** is one unit: all of it is stored, or none. A request's change is one; a use case's steps are one (`POST /use-cases/<name>/run`, for a use case whose steps name the operations they invoke: a designed use case is a walkthrough today, run operation by operation); a custom operation's `ctx.tx.run` calls are one with it; `engine.transaction(caller, work)` groups others, and the seed and the users' reconciliation at start run in it, as the system. A transaction inside another joins it as a savepoint: its own failure undoes only its own changes, and the hooks run once, for the outermost, after the store has committed. It joins only as the same caller: another principal, other roles, another owned-record scope or another bypass mode is refused (403), so no inner call borrows the outer one's privileges, or lends it its own.

**The hooks:**

| Hook | When | In the transaction? | May refuse? | For |
|---|---|---|---|---|
| `before…`, `after…` of each operation | around each operation | yes | yes: everything rolls back | the record being changed; follow-up changes |
| `beforeCommit(data, ctx)` | after all its operations, before commit | yes | yes: rolls back | checks across everything it changed |
| `afterCommit(data, ctx)` | after commit | no | no: it is stored | side effects: notify, call another system |
| `afterRollback(data, ctx, error)` | after rollback | no | no | cleanup, logging |
| `afterTransaction(data, ctx, outcome)` | last, either way | no | no | observing |
| `beforeTransaction(ctx)` | before it begins | no | yes: nothing has started | the `Application` only |

- Each changed entity's Entity Class gets the commit-time hooks, in the order its entity first changed, with the whole transaction's data.
- Inside the transaction a hook reads and changes records only through `ctx.tx`, and never calls another system: a rollback cannot undo that.
- After the transaction a hook never changes the outcome: a failure is logged at `error`, and the transaction stays as it ended.

```json
{ "id": "6251f02e", "operation": "Assign employee to project", "principal": { "id": "u-7", "name": "Maya Chen", "roles": ["projectCoordinator"] },
  "operations": [
    { "entity": "ProjectAssignment", "operation": "create", "action": "create", "id": "a7…", "record": { … }, "changed": ["assigns", "belongsTo"], "input": { … }, "at": "…" },
    { "entity": "Employee", "operation": "update", "action": "update", "id": "e2", "record": { … }, "before": { … }, "changed": ["status"], "input": { … }, "at": "…" }
  ] }
```

That object is what the business event recorder reads in `beforeCommit` ([business-events.md](business-events.md)).

**Concurrency.** The JSON store runs transactions one at a time, and a read from outside the open transaction sees only what was committed before it began. On PostgreSQL, a transaction is one `SERIALIZABLE` database transaction on one connection, so a rule that reads other records (a capacity, a uniqueness) and the write it allows cannot interleave with another transaction's: when they would, the database refuses one, and the engine runs that transaction again from the start (up to three times) before answering `409`. Optimistic concurrency makes a write conditional on the version read (`UPDATE … WHERE id = $1 AND version = $2`). The design's `locks` are not acquired as such: serializable transactions give what they were for.

## 10. Storage

*Built.* The engine uses one interface, `Store` (`store/Store.ts`); the project chooses the store with `MDE_PERSISTENCE`.

| | `JsonStore` (`json`, the default) | `PostgresStore` (`postgres`) |
|---|---|---|
| Records | in memory, persisted to `app/data/data.json` after every committed transaction (written to a temporary file, then renamed) | the application's own database, in the tables and columns the design names (`storage.table`, each attribute's `column`) |
| Schema | none | **the application's**: its migrations create the tables; the store reads which columns exist and writes only those, and logs once each attribute it cannot store |
| Transactions | one at a time; each change noted with how to undo it, undone on failure; a nested one is a savepoint; reads from outside see the committed records | one `SERIALIZABLE` database transaction per unit, run again on a serialization failure; a nested one is a `SAVEPOINT` |
| Writes | in memory | a stored record by `UPDATE`, a new one by `INSERT`: two records written at once with the same key are a conflict (`409`), never an overwrite; a duplicate or a broken reference in the database is `409`, not a fault |
| Reads by value | the records compared in memory | `find`: a `WHERE` on the columns (a list's filters, uniqueness, a referenced record before a delete, a rule's related records) |
| Optimistic write | compared and written in one step | one `UPDATE … WHERE <key> AND <version>` |
| History | in the same file | `mde_history`, created the first time it is needed |
| The runtime's documents | in the same file, under `documents` | `mde_documents (collection, id, data jsonb)`, created the first time it is needed, with the users' emails unique |
| Seeding | the seed is loaded when there is no data file yet | never: the application's own seed fills the database |

**Values** come out in the application's terms: dates as `YYYY-MM-DD`, times as ISO strings, numbers as numbers.

**The runtime's documents** are what the runtime keeps that is not an entity, beside the records and in the same transactions: today, the users (collection `users`, §11). They are not in `/api/…`.

**The seed** (`engine/seed.js`), `app/data/seed.json`: `{ "<Entity>": [records] }`, loaded through the engine as the system, each record checked like any other create, in the seed's order (a referenced record first). It accepts the common variations of a seed written for another backend (any spelling of an entity's name, a field as its column, `clientId` for `client`, an enum value in any case); a record the model refuses is skipped with a warning. `$patch` updates records after they are all in; `$users` gives the users who are no record (§11).

## 11. Authentication, users and authorization

*Built, except the Authorizer component.* The design is [authentication.md](authentication.md); in short:

**Who is calling** is decided by `RuntimeAuth` (`auth/RuntimeAuth.ts`), over `@omnibuilder/auth`, by `AUTH_MODE`:
- **`none`** (the default while no entity applies `user-account`): the caller names its actor and role (`x-actor`, `x-role`), trusted as sent. For a prototype before users; never security.
- **`local`** (the default once an entity applies `user-account`): users log in with email and password (`POST /auth/login`) and carry a signed session (an `HttpOnly`, `SameSite=Lax` cookie, or a bearer token). A request about records with no session is `401`. `AUTH_SECRET` is required.

**The principal** is the user: `{ id, name, email, roles, records }`, where `roles` are every role the user holds now and `records` the business records it is (`[{ entity: "Employee", id: "e1" }]`). History, `createdBy` and the log name the user.

**Users** are profiles kept beside the records (`RuntimeUserStore`, the store's `users` documents):
- An entity whose records are people applies the **`user-account`** Feature (`{ "email": "email", "name": "fullName", "roles": ["employee"] }`). After each change to such a record, in the record's transaction, its user is found by email or created, and linked; a changed email moves the link; a deleted, soft-deleted or no-longer-`active` record keeps its link, inactive, and its roles no longer count.
- One email is one person: an Employee and a Client Contact with the same email are one user, holding both records' roles.
- **Linking a record to a user who already exists** gives that user the record's roles, so it is not for whoever may write the record: only the system (the seed, the reconciler) and the user administrator (`AUTH_ADMIN_ROLE`) may. Anyone else may give a record a new user (which has no password until it is given one), or keep the one it has; otherwise `403`.
- At start, the seed's `$users` (an administrator who is no record) are created once, by email, and every record of a mapped entity is provisioned (`UserAccountReconciler`), so records written by the application's own migrations or before the Feature was applied get their users.
- The administrator (`AUTH_ADMIN_ROLE`) manages users' own roles, status and passwords through `/auth/users`.

**The development bypass:**
- `AUTH_BYPASS=1` lets the login page list the users and log in as one without a password: the same signed session a login gives. It needs `NODE_ENV=development` (or `test`): a server whose `NODE_ENV` is not set is not taken for a developer's machine. The same holds for `AUTH_DEV_PASSWORD`.
- The Workbench's bypass of Authorization (`x-mde-bypass-authorization`) is honoured, in any mode, only with the token the runtime writes at start (`.runtime-token`, beside its log), which the Workbench forwards. No constant value (`1`) is honoured: in `none` every caller already names its role, and a bypass anyone could send would skip even that.
- `none` trusts the role a caller names, so it listens on loopback only, unless `AUTH_NONE_ALLOW_NETWORK=1` says the listener is reachable only by its developer.

**Authorization** (`engine/authorization.ts`), the generated `authorization.json` (by `mde authorization`, or the application's own script): for every operation, the engine checks the principal's roles against the entity's table (operation × role → Yes / No / Conditional by a rule); one role granting is enough; roles match whatever their case. It fails closed: once the application has its `authorization.json`, an entity it leaves out stops the model from loading, and an operation an entity's table does not list is refused; only an application with no Authorization at all (a prototype) is open. A change is authorized on the record as stored and on the record as it will be, so a grant that holds only for a state, or for one's own records, cannot be met by the patch itself. A refusal is `403`, logged at `warn`.

**The `Authorizer`** (`engine/Authorizer.ts`) answers the engine's two questions; the runtime's is `GrantAuthorizer`:
- **`authorize(principal, entity, operation, record)`:** the grants above, then, for an entity applying `own-records-only`, whether the record is the principal's own. The engine asks it for every operation (the stored record; the new one for a create), whatever calls it.
- **`restrict(principal, entity)`:** the condition on the records a read returns to the caller: a list, a record by id (another's is *not found*, so its existence is not shown), an operation's `list`/`get` run through `ctx.tx.run`. It is applied before the `beforeQuery` handlers, which may narrow it, never widen it.
- **Not restricted: the reads rules and hooks make** (`ctx.tx.records`, `ctx.tx.get`). A business rule judges every record, whoever is asking: a capacity rule counts every assignment, not only the caller's.
- **`own-records-only`:** for the roles it limits (`roles`; none: every role), a principal reads and changes only its own records: those that are its record (`$self`: the Employee who is me), or refer to it (`owner`: `ProjectAssignment.assigns`), through the records its user is linked to. A principal holding any role it does not limit (an administrator) is not limited. An entity with nothing to own it by stops the start.
- **Replaceable:** an application provides its own in `configure(c)`, usually extending `GrantAuthorizer` and deciding after `super`, never instead of it.
- The development bypass skips both.

**The super-user** *(built, 0.19.0)*: `AUTH_SUPER_USER_ROLE` names a role whose holders pass every authorization check (`SuperUserAuthorizer` wraps whichever Authorizer the application has, and lifts the read restriction for them alone). Business rules, constraints, transitions and validation still apply. With `AUTH_MODE=none` it is refused outside development. Its changes are logged at `info`, its reads at `debug` (mde `specs/design/framework/super-user.md`).

## 12. The HTTP API

*Built* (`http/routes.ts`): a thin layer over the engine. It reads the request, asks `RuntimeAuth` who is calling, calls one engine function, and answers with its result or its refusal.

| Route | What |
|---|---|
| `GET /health` | the application, its project, `healthy`, the model's source, the persistence, the number of entities, the authentication mode |
| `GET /model`, `GET /use-cases`, `GET /capabilities` | the model, for a caller who may use the application (logged in, in `local`) |
| `GET /api/<Entity>[?attr=value]` | the records (filters: query parameters naming an attribute), each with `_labels` for the references whose target the caller may read |
| `GET /api/<Entity>/<id>` | one record, with `_labels` |
| `POST /api/<Entity>` | create (`201`) |
| `PATCH /api/<Entity>/<id>` | update (a partial update) |
| `DELETE /api/<Entity>/<id>` | delete (`204`) |
| `POST /api/<Entity>/<operation>` `{ id, … }` | an operation by name: a transition, or a custom operation |
| `POST /use-cases/<name>/run` | a use case's steps, as one transaction (a use case whose steps name their operations; a designed use case is a walkthrough) |
| `GET /history/<Entity>/<id>` | a record's changes |
| `GET /meta` | the application as it describes itself: its parts, each with its runtime schema (mde `specs/design/framework/runtime-schemas.md`); `design: true` when its pages may be designed; `superUserRole` |
| `GET /meta/<part>`, `/meta/<part>/schema` | a part (`data-model`, `use-cases`, `access-control`, `ui`, `api`: the API as OpenAPI 3.1, `workflow`), and its JSON Schema |
| `GET /meta/ui/catalog` | the page catalog: every page, what it performs, and for whom |
| `PUT`, `DELETE /meta/ui/layouts/<page>` | the page designer: a page's layout saved in `ui.json` for everyone, or removed (anyone signed in) |
| `GET /api/__mde/operations` | every operation, for `mde probe` |
| `/auth/…` | `settings`, `login`, `login-as`, `logout`, `me`, `password`, `users` (§11) |

- **An entity in a path** may be its name in any case, or its plural with an `s` (`/api/employees`).
- **Refusals** answer `{ code, message, rule?, violations }` with their status (§7); a fault answers `500` with a generic message.
- **Bodies** are JSON objects, at most 1 MB (`413`), sent as `Content-Type: application/json` (else `415`): another site's form can post without a CORS preflight, but not JSON, so a change cannot be forged from one. A path that is not correctly encoded is `400`.
- **Logging in** answers with the session's `HttpOnly` cookie; the bearer token itself only to a client that asks (`token: true`). Five wrong passwords in a row for one email lock its logins for fifteen minutes (`429`).
- **Cross-origin:** local origins (`localhost`, `127.0.0.1`) may call it from a browser, with credentials; `MDE_RUNTIME_ORIGINS` (comma-separated, or `*`) replaces them. The allowed headers are `Content-Type`, `Authorization`, `x-role`, `x-actor`; the bypass header is not, so a page on another origin cannot send it.
- **The pages on the same port** *(built, 0.9.0)*: a request the runtime doesn't answer goes to the application's pages, through Vite inside the runtime in development and as built files in production, so the pages call their own origin (§23, decision 3; [start-without-building.md](start-without-building.md)). `MDE_SERVE_PAGES=false` turns them off.

**Composed in.** `createRoutes(ctx, designRoutes)` takes an optional handler tried first: that is how the Workbench serves its own routes in front of the runtime's without the runtime depending on it (§18). Without `auth`, `createRoutes` serves in `AUTH_MODE=none`.

## 13. How it starts

*Built.* The application is one object, an **`Application`** (`src/app/`), which builds the components through its **`Container`**, holds them, and starts and stops them. An application extends it in `app/backend/app.ts` and adds only what is its own; one that does not runs as a plain `Application` with the module's `entityClasses`.

```ts
// app/backend/app.ts
import { Application, GrantAuthorizer } from "@omnibuilder/runtime";
export class HRPrototype extends Application {
  entityClasses = { ProjectAssignment, Employee };               // or a list of classes, named after their entities
  configure(c) { c.provide("authorizer", async (c) => new HRAuthorizer((await c.get("model")).entities)); }
  async onStart() { this.log.info("HR-Prototype ready"); }
  async afterCommit(data, ctx) { /* after every committed transaction */ }
}
if (import.meta.main) Application.main(HRPrototype);             // node app/backend/app.ts
```

| Member | What it gives |
|---|---|
| `static main(AppClass)` | runs it: the project from the nearest `mde.json`, `start()`, stop on `SIGINT`/`SIGTERM` |
| `static forProject(project, options)` | the project's application: the `Application` subclass its `app.ts` exports (by any name; from any copy of the runtime package), else a plain one with the module's `entityClasses`. What `mde runtime` and the Workbench run (`startRuntime`) |
| `config`, `log`, `model`, `store`, `auth`, `authorizer`, `features`, `engine`, `authenticator`, `api`; `get(name)` | the components, once started; `get` for any, including one the application added |
| `configure(c)` | nothing: the runtime's defaults. An override replaces or adds components, before any is made |
| `transaction(principal, fn)` | `fn(ctx)` in one transaction, as that principal, authorized as a request would be |
| `beforeTransaction` … `afterTransaction` | the application-wide transaction hooks (§9), for every transaction, before each Entity Class's |
| `onStart()`, `onStop()` | nothing |
| `start()`, `stop()` | below; `stop()` closes only what was made |

**The container** is a map of names to providers, each made once, on first use: no scopes, no tokens, no wiring by type, no decorators. A provider asks the container for what it needs, so replacing one component changes nothing else; a component needing itself through others is an error naming the circle. The runtime's components, by name (`Component`): `config`, `log`, `model`, `store`, `users`, `auth`, `features` (a registry of its own per application), `entityFactory`, `authorizer`, `eventOutbox`, `eventConsumers`, `events`, `engine`, `authenticator`, `api`; `processEngine` is reserved for an adapter the application provides.

**Adapters.** A replaceable implementation of a capability is registered as a plugin (`c.registerPlugin({ id, capability, apiVersion: 1, create })`) and chosen explicitly: `c.selectPlugin(capability, id)` in `configure(c)`, or by configuration, `MDE_ADAPTERS='{"store":"acme.store"}'`. Registering one never replaces a provider that already exists (the built-in store) until it is selected; a capability nothing provides yet takes the first registered. A provider cannot be replaced once made, and at stop every made component with a `stop()` or `close()` is disposed, in reverse order of making.

```mermaid
sequenceDiagram
  autonumber
  participant CLI as mde runtime / node app.ts
  participant APP as Application
  participant C as Container
  participant ST as Store
  participant API as HttpApi
  CLI->>APP: forProject(project) / main(HRPrototype)
  APP->>C: the runtime's providers, then configure(c)
  APP->>C: config: mde.json, MDE_RUNTIME_PATHS, the .env, checked
  APP->>C: log (runtime.log, MDE_LOG_LEVEL)
  APP->>C: MDE_ADAPTERS: the adapters chosen by configuration
  APP->>C: engine → model (the design, the Entity Classes), store, auth, features, entityFactory, authorizer, events
  APP->>APP: AUTH_MODE=none: loopback only (unless AUTH_NONE_ALLOW_NETWORK=1)
  APP->>ST: load data.json, or the seed
  APP->>APP: local: the seed's $users; a user for every mapped record
  APP->>APP: events: each subscription's state, then delivery
  APP->>C: api → authenticator (writes the Workbench's token)
  APP->>API: listen (MDE_RUNTIME_PORT, HOST)
  APP->>APP: onStart()
```

- **The log** is `app/logs/runtime.log`; the runtime prints its address, model source, entity count, persistence and authentication mode.
- **Subscriptions before requests:** the business events' subscriptions are prepared, and delivery started, before the API accepts its first request.
- **A start that fails stops what it made;** it never leaves a half-started server listening.
- **It stops** on `SIGINT` or `SIGTERM`: `onStop()`, then event delivery, the server, the store and the other components, each step attempted even when one before it failed (the failures are reported together).
- **The Workbench** starts it the same way, as a separate process, when nothing answers at the application's address (§18).
- **`startRuntime({ project, port, host })`** (`http/server.ts`) is `Application.forProject(…).start()`, kept for the CLI and the Workbench.

## 14. Interactions

How the components work together, scenario by scenario. Startup is in §13.

### A change through the components

```mermaid
sequenceDiagram
  autonumber
  participant UI as Page (one data-access module)
  participant API as HTTP API
  participant RA as RuntimeAuth
  participant E as Engine
  participant EC as Entity Class
  participant F as Features
  participant ST as Store
  UI->>API: POST /api/ProjectAssignment (session cookie)
  API->>RA: callerOf(request)
  RA-->>API: { principal } (or 401)
  API->>E: create("ProjectAssignment", body, caller)
  E->>E: authorize: the principal's roles × authorization.json (or 403)
  E->>ST: begin
  E->>EC: create(input, ctx)
  EC->>EC: prepare, beforeCreate (+ Features' handlers)
  EC->>EC: validate, the key free, checkRules (conditions, unique, code: this.assignmentCommitment)
  EC->>ST: write (history when audited)
  EC->>F: afterCreate handlers (user-account: the user, in the same transaction)
  EC-->>E: record, or a refusal
  E->>EC: beforeCommit (each changed entity)
  E->>ST: commit (or rollback)
  E->>EC: afterCommit / afterRollback, afterTransaction
  E-->>API: record
  API-->>UI: 201 record with _labels, or { code, message, rule }
```

### Logging in

```mermaid
sequenceDiagram
  autonumber
  participant UI as Login page
  participant AR as /auth routes (NodeAuthRoutes)
  participant EP as AuthEndpoints
  participant LS as LoginService
  participant US as RuntimeUserStore
  participant ST as Store (documents)
  UI->>AR: GET /auth/settings
  AR-->>UI: { mode: local, bypass }
  alt the bypass is on (development)
    UI->>AR: GET /auth/users
    AR-->>UI: the users who may log in (name, roles)
    UI->>AR: POST /auth/login-as { userId }
  else a password
    UI->>AR: POST /auth/login { email, password }
  end
  AR->>EP: handle(method, path, principal, body)
  EP->>LS: login(email, password) / loginAs(userId)
  LS->>US: findByEmail / get
  US->>ST: documents("users")
  LS->>LS: verify the scrypt hash (or the development password); the user may log in
  LS-->>EP: user, session (signed: user id, session version, expiry)
  EP-->>AR: 200 { principal, token }, Set-Cookie mde_session (HttpOnly, SameSite=Lax)
  AR-->>UI: the principal; every later call carries the cookie
  Note over UI,AR: a 401 from any call returns to /login; POST /auth/logout clears the cookie
```

### A custom operation

```mermaid
sequenceDiagram
  autonumber
  participant UI as Page
  participant API as HTTP API
  participant E as Engine
  participant RB as RuleBook
  participant EC as Employee (application's Entity Class)
  participant TX as ctx.tx
  participant ST as Store
  UI->>API: POST /api/Employee/assignSkill { id, skill, level }
  API->>E: run("Employee", "assignSkill", args, caller)
  E->>ST: begin
  E->>E: authorize Employee.assignSkill for the principal's roles
  E->>ST: the Employee the id names (404 when none)
  E->>RB: the rules assignSkill enforces, on the record as it is
  E->>EC: assignSkill(record, ctx) — ctx.input: { skill, level }
  EC->>TX: run("EmployeeSkill", "create", …)
  TX->>E: run (authorized, checked, hooked, audited as EmployeeSkill.create)
  EC->>TX: run("Employee", "update", …)
  TX->>E: run (as Employee.update)
  EC-->>E: the result, or this.refuse(message)
  E->>ST: commit (or roll everything back)
  E-->>API: the result
  API-->>UI: 200, or the refusal
```

### Provisioning a user with a record

```mermaid
sequenceDiagram
  autonumber
  participant E as Engine
  participant EC as Employee (EntityClass)
  participant UA as UserAccountFeature (afterCreate handler)
  participant UP as UserProvisioner (@omnibuilder/auth)
  participant US as RuntimeUserStore
  participant ST as Store
  E->>EC: create(input, ctx)
  EC->>ST: write the Employee
  EC->>UA: afterCreate(record, ctx)
  UA->>UP: recordSaved(mapping, record)
  UP->>US: findByRecord / findByEmail
  alt no user with that email
    UP->>UP: User.create(email, name)
  end
  UP->>UP: link(Employee, id, roles, active)
  UP->>US: save(user)
  US->>ST: putDocument("users", …) — in the same transaction
  EC-->>E: record
  E->>ST: commit: the Employee and its user together, or neither
```

### The Workbench forwarding a request

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (Workbench page)
  participant WB as Workbench (AppRuntime)
  participant RT as The application's runtime
  B->>WB: GET /api/Employee?folder=… (x-mde-bypass-authorization: 1, when bypass is on)
  WB->>RT: GET /health (the first time)
  alt nothing answers
    WB->>RT: start: mde runtime <project> --port (MDE_RUNTIME_PATHS)
    WB->>RT: /health, until healthy
  else another application answers
    WB-->>B: 502: give this one its own MDE_RUNTIME_PORT
  end
  WB->>WB: the bypass header: replaced by .runtime-token
  WB->>RT: GET /api/Employee (folder removed)
  RT-->>WB: the answer
  WB-->>B: the answer, as is
```

### A scenario run

```mermaid
sequenceDiagram
  autonumber
  participant CLI as mdex-scenarios (mde:test)
  participant R as runner
  participant W as World (per scenario)
  participant API as runtime HTTP API (in process)
  participant ST as Store (empty per scenario)
  participant CV as coverage
  CLI->>R: project, persistence json | postgres | both
  R->>R: load the model once, with the Entity Classes
  opt postgres
    R->>ST: a database from the application's migrations
  end
  loop each scenario
    R->>W: a fresh engine and API over an empty store
    W->>ST: Given: records made as the system
    W->>API: When: actions as the role the step names
    API-->>W: results and refusals, recorded
    W->>W: Then: what the phrases expect
  end
  R->>CV: what was performed, against the model
  CV-->>CLI: operations, use cases, rules, pages not covered
  R-->>CLI: Cucumber JSON (evidence/tests/scenarios.json), exit 1 on a failure
```

## 15. Logging

*Built.* One log per application, `app/logs/runtime.log`, as much as `MDE_LOG_LEVEL` says:
- `error`: faults only;
- `warn`: also each refusal, with its code and rule;
- `info` (the default): also each request and its answer, with the time it took;
- `debug`: also what the engine did: each operation, the record written, the rule checked, by whom.

Each request has a correlation id, on every line it causes. `ctx.log` is a `Logger` for the call, tagged with the component and the principal:

```
2026-10-17T10:35:49Z [ff709b77] INFO entity:ProjectAssignment principal=u-7(projectCoordinator) assigned e2 to p1
```

**Each application has its own log.** The `Application` makes a sink for its log file and level (`createLogSink`), and its logger, the engine's, the rule book's and the event dispatcher's write through it; a request's lines carry the same file and level. Nothing is set process-wide, so two applications in one process (tests, the Workbench) never write into each other's log.

Passwords, session tokens and the Workbench's token are never logged. Operational logs do not replace business history (`audit-trail`).

## 16. Configuration

The project's `.env`, over the process environment, read for the project by `runtimeEnvironmentOf` (`services/environment.ts`):

| Setting | For |
|---|---|
| `MDE_RUNTIME_PORT`, `HOST` | the application's one port: its API and its pages; the Workbench finds it there (or at `MDE_RUNTIME_URL`) |
| `MDE_RUNTIME_ORIGINS` | the browser origins allowed besides the local ones |
| `MDE_PERSISTENCE` (`json`, `postgres`), `DATABASE_URL` or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | the store |
| `MDE_LOG_LEVEL` | the log |
| `MDE_ADAPTERS` (JSON) | the adapter chosen for a capability, by its plugin id (§13) |
| `AUTH_MODE`, `AUTH_SECRET`, `AUTH_SESSION_HOURS`, `AUTH_ADMIN_ROLE`, `AUTH_COOKIE_SECURE` | authentication (§11) |
| `AUTH_NONE_ALLOW_NETWORK` | lets `AUTH_MODE=none` listen on a non-loopback address (a container's own network), warned at start |
| `EVENT_SENDER_ID`, `EVENT_LEASE_SECONDS`, `EVENT_MAX_ATTEMPTS`, `EVENT_DISPATCH_INTERVAL_SECONDS`, `EVENT_WEBHOOK_<NAME>_URL` and `_SECRET` | business event delivery ([business-events.md](business-events.md)) |
| `AUTH_BYPASS`, `AUTH_DEV_PASSWORD` | development only: refused unless `NODE_ENV=development` (or `test`) |
| `MDE_RUNTIME_PATHS` (JSON) | set by the Workbench: where it keeps the data, seed and log files, and older entity and use case folders |
| `MDE_SERVE_PAGES`, `BASE_PATH` | whether the runtime serves the application's pages (`app/frontend/`), and where they live |

The folders come from the project's `mde.json` (`specs`, `app`).

Errors found at start stop it with a message: an unknown `MDE_PERSISTENCE`, `AUTH_MODE` or log level; `local` without an `AUTH_SECRET` of 32 characters; the bypass in production; `none` on a non-loopback `HOST` (unless `AUTH_NONE_ALLOW_NETWORK=1`); an `MDE_ADAPTERS` that is not a JSON object naming registered plugins; a design that does not load; a database without the design's tables.

*Built:* `Config` (`src/app/Config.ts`) reads them once, at start, and checks them together; every component takes its settings from it. A setting the runtime does not know is the application's own: `app.config.get("PAYROLL_URL")`, `number(…)`, `flag(…)`.

## 17. Testing

*Built.* Two levels:

**CI** (`.github/workflows/architecture-ci.yml`) runs on every push to `main` and every pull request: `npm ci` (with the lockfile), Chromium for the browser scenarios, the build of every package, and every package's tests.

**The runtime's own suites** (`packages/runtime/test`, `packages/auth/test`, `packages/help/test`, `node --test`), with architecture-boundary tests (`test/architecture-boundaries.test.js`: the store imports no engine code; a nested transaction keeps its caller; an override cannot skip the base lifecycle; adapters are chosen explicitly): the model loader, the rules and their refusals, the Features, the Entity Classes and the lifecycle order, transactions and their hooks, the stores, the seed, authorization, authentication on the runtime's server, the NestJS adapter in a real Nest application, logging, and the scenario runner itself.

**An application's scenarios** (`src/testing/`, the `mdex-scenarios` command, run by the application's `mde:test`):
- **Written in Gherkin**, in `app/tests/features/*.feature`, in the runtime's generic steps (`testing/steps.ts`): one phrase each, driven by the model, so they serve every entity of every application. `mdex-scenarios --steps` prints them. An application adds its own in `app/tests/steps.mjs`, tried first.
- **Tagged** with what they prove: `@rule:<id>`, a use case's id (`@assign-employee`), an operation as `@<entity>.<operation>` in any spelling (`@project-assignment.create`), `@feature:<id>/<promise>`, `@page:<page>`, `@e2e`. A tag naming nothing in the model, or an operation the scenario never performed, is reported.
- **Run against the runtime**, each scenario from an empty store of its own, so scenarios never depend on each other or on the developer's data: an in-memory JSON store, and, when `.env` names a database, a database made for the run from the application's own migrations (`<DB_NAME>_scenarios_<n>`), dropped after it. Seeded rows are made as the system; actions go through the HTTP API as the role the step names, so the refusals are the ones the pages get. (Scenarios run in `AUTH_MODE=none`.)
- **In a browser:** a scenario tagged `@e2e` runs the same phrases on the application's real pages (Playwright), on five conventions: `/login` has a button per role; an action is on the design page whose `actions` hold it; a field is labelled with its attribute's title; the action's button is named with the operation's title; a refusal is shown in `role="alert"`. A screenshot after each step, and a storyboard (`evidence/tests/e2e.md`).
- **Coverage** (`testing/coverage.ts`), measured against the model by what the scenarios did, not only what their tags claim: every operation performed through the API; every use case proven; every rule both refused and accepted; every page used in a browser. What no passing scenario covers is printed.
- **Reported** as Cucumber JSON (`evidence/tests/scenarios.json`), which `mde verify` reads.

## 18. The Workbench and the runtime

The Workbench (the `mde` tools) is a client of the runtime, like the application's pages:

- **The application's own runtime,** where the project's `.env` says, as the runtime and the pages have it: `MDE_RUNTIME_URL`, else `MDE_RUNTIME_PORT`, else 3092. The Workbench forwards every request about records to it (`app-runtime.ts`) and answers with what it answers. Its **Start** runs the application's `mde:start` with the project's `.env`, never with its own address as the runtime's (which once made an application's runtime take the Workbench's port). When nothing answers there, it starts the runtime itself (`mde runtime <project>`, with `MDE_RUNTIME_PATHS`), and stops it when it stops; one the application started is used as it is. A runtime serving another application at that address is refused.
- **An application on the App Runner** (its `package.json` start is `mdex-app start`, as the starter writes it): the Workbench's App view runs it through `mdex-app` (Start, Restart, Stop, Build, Test), shows its live state, and never starts a runtime of its own for it. It reads the running application as it describes itself (`/health`, `/meta`: its server, APIs, meta model and pages), read only (mde `specs/design/workbench/running-app.md`).
- **The bypass.** When the Workbench's user turns on "bypass authorization", the Workbench forwards the runtime's token (`.runtime-token`) instead of the page's `1`, so it works against a runtime with logins.
- **Embedded.** The Workbench can also serve the runtime's routes in its own process (`createRoutes(ctx, designRoutes)`, with its own design routes first), for the design views; that engine has no users and serves in `AUTH_MODE=none`.
- **It never runs the application's code itself** for records: the runtime process loads `app.ts`.

## 19. The lifecycle contract, realized

Each point of the [portable lifecycle contract](portable-application-lifecycle.md), and where the MDE runtime carries it out:

| Contract | MDE runtime | Status |
|---|---|---|
| Initialize the application | `Application.start()`: the components through the container, the model (validated; a missing method stops it), the store, the users, HTTP | Built |
| Resolve the authenticated principal | `RuntimeAuth.callerOf`, from the session or the named role | Built |
| Mandatory read restriction | `Authorizer.restrict`, on every read that returns records to the caller, before `beforeQuery` | Built |
| `beforeQuery`, `afterQuery` | `EntityClass.beforeQuery`, `afterQuery`, inside `get` and `list` | Built |
| `beforeCreate`, `beforeUpdate`, `beforeTransition`, `beforeDelete` | the `EntityClass` hooks, before the checks | Built |
| Required fields, `validate` | `EntityClass.validate`, `checkRules`, then the Features' `validate` handlers, on the record as the hooks left it | Built |
| Conditional atomic write | `write` with `ctx.expect`: the store's compare-and-write | Built |
| `afterCreate`, `afterUpdate`, `afterTransition`, `afterDelete` | the `EntityClass` hooks, in the transaction | Built |
| Custom command | the Entity Class's method of the operation's name, changing records through `ctx.tx.run` | Built |
| `beforeTransaction` | `Application.beforeTransaction` | Built |
| `beforeCommit`, `afterCommit`, `afterRollback`, `afterTransaction` | each changed entity's `EntityClass`; the `Application` first, when there is one | Built for Entity Classes |
| Business rule | a condition or `unique` rule in the design; a `code` rule's method | Built |
| Feature realization | `contributions` at load, `initHooks` when the engine is made | Built |
| Non-HTTP entry points | `engine.transaction(caller, …)`, `ctx.tx.run`, the seed as the system: the same authorization and checks | Built, with `app.transaction(principal, …)` proposed |

## 20. The application's own code

*Built.* An application on the runtime writes only what the design cannot say:

```ts
// app/backend/app.ts: the application's code for the MDE runtime
import { ProjectAssignment } from "./ProjectAssignment.ts";
import { Employee } from "./Employee.ts";
export const entityClasses = { ProjectAssignment, Employee };
```

- **An Entity Class per entity that needs one**, in its own file beside `app.ts`, extending `EntityClass`: the method of each `code` rule, the method of each **custom operation** (generated by the AI from the design), and hooks where behaviour is needed around an operation.
- **What it may not do:** open its own transaction, skip authorization, write a record except through an operation (`ctx.tx.run` or `super`), keep state between calls, or call another system before commit.
- **What it may replace or add**, by extending `Application` (§13): a component in `configure(c)` (the authorizer, the authenticator for an identity provider, the user store, a store, a Feature of its own, a notifier), what to do once started, and hooks on every transaction.

## 21. Design patterns

The patterns the runtime uses, by name, with the classes that carry them. They are the conventional ones on purpose: someone who knows them reads the code by them.

**Structure**

| Pattern | Where | Why |
|---|---|---|
| **Layers** | HTTP → auth → engine → entity → store (§4) | each layer depends only on those below |
| **Ports and adapters (hexagonal)** | `Store` with `JsonStore`, `PostgresStore`; `UserStore` with `RuntimeUserStore`, `PgUserStore`, `MemoryUserStore`; `Authenticator` with `SessionAuthenticator`, `NamedRoleAuthenticator` | the core sees an interface; storage and identity are replaceable |
| **Facade** | `Engine` (one entry point for every read and change); `Auth` (the authentication parts behind one object) | callers see one object, not the parts |
| **Composition root** | `Application` and its `Container`; `Auth`'s constructor | everything is made and wired in one place; nothing builds its own collaborators |
| **Dependency injection (constructor)** | the engine given its store, features and users; an Entity Class its engine and entity; `LoginService` its store, hasher, codec, settings | parts are replaceable and testable; no globals |
| **Registry** | `FeatureRegistry` (Features by id); the engine's Entity Classes by entity | find a part by name, once, at load |
| **Plugin** | Features: each attaches itself to the entities that apply it (`initHooks`), and an application may register its own | cross-cutting behaviour added without the entity knowing |

**Behaviour**

| Pattern | Where | Why |
|---|---|---|
| **Template method** | `EntityClass.create`, `update`, `transition`, `delete` call `this.beforeCreate()` … `afterDelete()`; an override does its work and calls `super` | the frame of an operation is fixed; the steps are extensible |
| **Hook chain** (observer, by lifecycle point) | `LifecycleHandlers`: each point holds a list of handlers, fired in order by the base hook | several Features take part at one point without knowing each other |
| **Strategy** | the store (JSON or PostgreSQL), the authenticator (session or named role), a rule's kind (precondition, constraint, unique, code) in `RuleBook` | one interface, behaviour chosen by configuration or the design |
| **Interpreter (metadata-driven)** | the design read as data: conditions (`meta/conditions.ts`), operations' actions, rules' `when`/`forbid`, the Authorization table | the application's behaviour is in its design, interpreted per call, not generated |
| **Command** | an operation run by name (`engine.run(entity, operation, args)`), a use case's steps, `ctx.tx.run` | operations are data that can be invoked, grouped and authorized alike |
| **Front controller** | `createRoutes`: one handler maps every path to one engine call | one place for authentication, refusals and logging |
| **Chain of responsibility** | `createRoutes(ctx, designRoutes)`: the Workbench's routes first, then `/auth`, then the runtime's | each handler answers or passes on |
| **Context object** | `Context` (principal, transaction, logger, what is running), passed down every call | no call state in globals or on shared objects |
| **Specification** | `Query`: `beforeQuery` handlers add predicates (`query.where`) that a read must match | reads narrowed by composable conditions, never widened |

**Data**

| Pattern | Where | Why |
|---|---|---|
| **Unit of work** | `Transaction`: what a transaction carried out (`operations`), committed or rolled back as one | all of it or none of it |
| **Nested transactions (savepoints)** | the stores' `transaction`: a nested one is a savepoint | a sub-step's failure undoes only itself |
| **Optimistic offline lock** | `OptimisticConcurrencyFeature` with `ctx.expect` and the store's compare-and-write | no locks across requests; a stale write is refused |
| **Data mapper** | `PostgresStore`: attributes to the design's tables and columns, values to the application's types | records stay plain data, independent of the schema's names |
| **Identity field** | the design's key (`id`, a generated UUID by default) | each record known by one stable id |
| **Undo log** | `JsonStore`: each change noted with the value before it, undone back to a savepoint's mark on failure; the values before the transaction are what a read from outside it sees | rollback, and committed reads, for an in-memory store, without copying every record |
| **Repository** | `UserStore`: users found by id, email or the record they are | the user model separate from where it is kept |
| **Value as data** (`TransactionData`) | the transaction as one plain JSON object for the commit-time hooks | what an event or an outbox will carry, already serializable |

**Adapters**

| Pattern | Where | Why |
|---|---|---|
| **Adapter** | `FunctionModuleEntityClass` (an older module of functions as an Entity Class); `NodeAuthRoutes` (the framework-neutral `AuthEndpoints` on `node:http`); the NestJS adapter (`AuthModule`, `AuthGuard`) | one implementation, several interfaces |
| **Null object** | `RuntimeAuth.none()`: no logins, the named role; `ANONYMOUS`, the principal of a caller who names no one | a caller always has a principal; no null checks downstream |
| **Enum as constants** | `LifecyclePoint`, `AuthMode`, `UserStatus`: `as const` objects | named values and "find references", with types stripped at run time |

**Not used, on purpose:** active record (records are plain data; their behaviour is the Entity Class's, stateless), service locators and decorators (wiring is explicit; decorators would need a build step), code generation for the backend (the design is interpreted).

## 22. Other stacks

The runtime is one realization of the Method's application architecture; an application may later move to its own backend (the `nest-carbon` stack: NestJS, PostgreSQL, React and Carbon) and keep its pages, which reach their data through one data-access module and a `.env` setting (`SERVER_SOURCE`).

- **The lifecycle contract** is the same on every stack ([portable-application-lifecycle.md](portable-application-lifecycle.md)); a NestJS backend realizes it in its services.
- **Authentication and users** are shared: a NestJS backend uses `@omnibuilder/auth` (`AuthModule.forRoot` from `/nest`, `PgUserStore` from `/pg`, the provisioner in its services' transactions), with the same `/auth` routes, settings and login page as the runtime.
- **The other Features** are generated per application on NestJS today, from each Feature's description; the runtime has them as shared code. *Proposed:* shared packages per stack for the data Features, and a small starter application per stack with users, authorization, the shell and the cross-cutting Features built in.

## 23. Decisions

1. **The runtime package is a dependency of the application:** `@omnibuilder/runtime` (`file:` while local, published later), installed by `mde:install`. *(2026-10-17)* The packages are the repository's npm workspaces: the runtime depends on `@omnibuilder/auth` by version, and the workspace links it while local. *(2026-10-19)*
2. **Authentication** is `@omnibuilder/auth`, framework-neutral: users linked to the records that are people (`user-account`), a login by email and password, signed sessions, a development bypass that skips only the password ([authentication.md](authentication.md)). *(2026-10-18; replaces the earlier decision for a `DemoAuthenticator` with a development password.)*
3. **One process, one port, in development and production; nothing built to start** *(2026-10-21, built)*: the runtime serves the application's API, its own routes and its pages (through Vite inside it in development) on `MDE_RUNTIME_PORT`; the pages call their own origin. The packages' exports name their source and the tools run from theirs: a build is for publishing and for a production bundle ([start-without-building.md](start-without-building.md)). `MDE_SERVE_PAGES=false` turns the pages off.
4. **The design is the only source the runtime reads** *(2026-10-16):* its meaning is compiled from the requirements; duplication between them is accepted for now, and the checks prove they agree.
5. **Custom operations are the Entity Class's,** generated by the AI, changing records only through `ctx.tx.run`; a missing method stops the model *(2026-10-18)*.
6. **Architecture principles** ([architecture-review-principles.md](architecture-review-principles.md)): the core owns its ports; concrete adapters are chosen only at the composition root (the `Application`); mandatory guarantees (authorization, validation, the transaction) cannot be bypassed by an override or a plugin; one execution path for every caller. The findings against them, and their status, are in [architecture-review-findings.md](architecture-review-findings.md) *(2026-10-20)*.
7. **No constant authorization bypass, and no-login mode on loopback only** *(2026-10-20)*: only the Workbench's per-start token bypasses; `AUTH_MODE=none` needs `AUTH_NONE_ALLOW_NETWORK=1` to listen elsewhere.
8. **Adapters are chosen, never slipped in** *(2026-10-20)*: registering a plugin does not replace an existing provider; `selectPlugin` or `MDE_ADAPTERS` does.
9. **Online help is the user guide** *(2026-10-20)*: one user documentation, read in the guide or beside the page, with the design's facts for the caller ([online-help.md](online-help.md)).
10. **Framework first** *(2026-12-09)*: what every application wrote for itself is the framework's: an application writes its design, its Entity Classes, its seed and its tests; the pages, the API, `/meta` and the App Runner come with the runtime (mde `specs/architecture/framework-first.md`).
11. **An application describes itself** *(2026-12-09)*: `/meta` serves every part of the design with its runtime schema, so a tool (the Workbench, an AI) reads the application instead of its source.
12. **The pages are the framework's, and open** *(2026-12-09)*: drawn from the model by convention, designed in place and saved in `ui.json`, extended with an application's own panel types; the framework stays domain-free (mde `specs/design/framework/pages-by-convention.md`, `pages-extensions.md`).

## 24. Proposed

**List search** ([list-search.md](list-search.md)): a list's search box searching one field (`status:open`, `owner:"Ana Lima"`, `start:>=2026-01-01`), each qualifier a token, the sort in the same box (`sort:start-desc`), run over the whole entity on the server, on JSON and as SQL.

**Publishing the packages** to npm, so the tools and an application depend on versions instead of a path to `mdex`.

**Business events and notifications.** Designed in [business-events.md](business-events.md), after the Method's Business Event Recording: the design declares events (compiled from the requirements' Business Events: the subject, the operation or use case that produces them, a condition, the facts, a version); an `EventRecorder` records each that happens in the transaction's `beforeCommit`, from the transaction's data, into an append-only outbox in the application's store (the recorder knows nothing of consumers); after commit a `Dispatcher` delivers each subscription's undelivered occurrences, at least once, in order, with retries, a dead-letter state and replay. Notifications are one consumer (a person told by email; in development written to `app/logs/mail/`); the process engine, case work, webhooks and the application's own handlers are the others. A workflow is still what waits, branches or holds state.

**Features not yet realized:** pagination and search (lists return everything today; search is designed, above), single-primary, and a declarative custom operation (`set`/`create` in the design schema, which `EntityClass.custom` already carries out).

**Locks:** the design's `locks` acquired by the PostgreSQL store (`SELECT … FOR UPDATE` on the named entities' rows), not only by an application's own code.

## 25. Status and order of work

| Area | Status |
|---|---|
| Model from the design; Entity Classes; required methods | Built |
| Engine frame; base `EntityClass`; rules; refusals; labels; history | Built |
| Custom operations as Entity Class methods | Built (2026-10-18) |
| Features: audit, concurrency, soft delete, immutable, unique, user-account; the engine's own | Built |
| Transactions, savepoints, the commit-time hooks; a nested transaction keeps its caller | Built (caller check 2026-10-20) |
| JSON and PostgreSQL stores; the runtime's documents; the seed | Built |
| Authentication, users, the bypass token; no constant bypass; no-login mode on loopback | Built (2026-10-18; hardened 2026-10-20) |
| Authorization of operations; the `Authorizer` with the read restriction; own-records-only | Built (2026-10-19) |
| Scenarios, browser scenarios, coverage | Built |
| `Application`, the container, `Config`, `beforeTransaction`, `app.transaction` | Built (2026-10-19) |
| Composition: the entity factory, adapter plugins (`registerPlugin`, `selectPlugin`, `MDE_ADAPTERS`), disposal in reverse order, clean-up after a failed start, the application's own log | Built (2026-10-20, 0.8) |
| Neutral error contracts (`src/contracts/`); architecture-boundary tests | Built (2026-10-20) |
| Business events: catalog, recorder, outbox, subscriptions, dispatcher, handler and webhook consumers; outbox and consumers replaceable; giving up, discard, the correlation id sent out | Built (0.6; replaceable 0.8; from OWF 0.20); a dedicated PostgreSQL outbox, the inbox and replay next |
| Work items (case work, ad-hoc) | Built (0.7); process mode and the agent runner next ([case-work.md](case-work.md)) |
| Online help (`@omnibuilder/help`), on the runtime and in NestJS | Built (0.8); HR-Prototypex has its guide and panel |
| `ProcessEngine` port | Port only (2026-10-20); no BPMN adapter |
| CI: install, build, and every package's tests on each push to `main` | Built (2026-10-20), passing |
| One process, one port; nothing built to start (the runtime serves the pages; the packages and the tools run from source) | Built (2026-10-21, 0.9.0) |
| Framework first: what every application wrote for itself (the starter, `mde init --stack mde-runtime`); composition; the capability with its entities | Built (0.10–0.13) |
| The pages (`@omnibuilder/pages`): profile pages by convention, dashboards, the page catalog | Built (0.12–0.13.3; pages 0.2–0.4) |
| `/meta` and the runtime schemas; the API as OpenAPI 3.1 (`/meta/api`); the workflow part | Built (0.14–0.17) |
| The page designer (layouts in `ui.json`); a list refused with 403 hidden | Built (0.18; pages 0.6–0.8) |
| The App Runner (`mdex-app`): start, status, stop, restart, build, verify; an unrecorded application found by its port | Built (0.18.2) |
| The super-user (`AUTH_SUPER_USER_ROLE`) | Built (0.19.0; auth 0.3.0) |
| The pages' Filter panel (quick search, chips, More), panel types an application adds (`Extensions`), the Chart panel, the Help add-on | Built (pages 0.10–0.14) |
| The pages' extension points: context values, lists read a page at a time, operations that ask for input, authorization from the application, controls, List hooks, page templates, pages of the application's own | Built (pages 0.15–0.17) |
| List search | In the browser, over the page's data (the Filter panel); on the server, designed ([list-search.md](list-search.md)) |
| Notifications, process and case consumers | Proposed, designed ([business-events.md](business-events.md)) |
| Process mode (BPMN on work items) | Built on the `bpmn-integration` branch, on hold since 2026-10-27; workflow is OWF's, which the runtime describes at `/meta/workflow` ([roadmap](roadmap.md)) |
| Pagination, single-primary, locks, declarative custom operations; publishing to npm | Proposed |

**Order of work:** the [roadmap](roadmap.md) keeps it. Built since 0.9: framework first, the pages, `/meta`, the designer, the App Runner, the super-user (above).
