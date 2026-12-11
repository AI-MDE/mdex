# The MDE runtime

> A short map of the source, by layer. The full architectural overview, current and kept up to date (the processes, the components, the Application and its container, business events, work items, online help, the status), is [docs/runtime-application-architecture.md](../../docs/runtime-application-architecture.md); where the two differ, it is right.

The runtime runs an application from its model, with no generated code: it loads the application's design (the requirements, for an application not yet designed), and serves its records over HTTP. A prototype is usable as soon as its sample data exists; the Workbench's Entity Data window and an application's generated pages are its clients.

## Layers

```text
HTTP          src/http/routes.ts       requests in, the engine's results or refusals out
  │   Auth    src/auth/                who is calling (RuntimeAuth), the users in the store, the user-account Feature's mappings (@omnibuilder/auth)
  │
Engine        src/engine/              every read and change: checks, rules, authorization, transactions
  │   │
  │   Store   src/store/               records and history (Store.ts: the interface; JsonStore, PostgresStore), persisted to app/data/data.json
  │
Meta          src/meta/                reads and loads the application's model: the design, or the requirements before there is one
```

Each layer depends only on those below it. The meta component depends on nothing above it: it can read an application without starting anything.

Code outside the runtime imports only the package's exports (`package.json`), each a folder's `index.ts`: `src/meta/`, `src/engine/`, `src/store/`, `src/auth/`, `src/http/` (and `src/http/server.ts`), `src/testing/`, and the root `src/index.ts` for an application's own code. Its layout inside each folder can change without its callers knowing. Nothing but the package's files sits at its root: the code is all under `src/`.

## Entity Classes and the lifecycle (`src/entity/`)

The engine (`src/engine/Engine.ts`) keeps the frame around every read and change: authorization, the transaction and its hooks, refusals, history. Each entity's work is its Entity Class (`src/entity/EntityClass.ts`): the application's class for the entity, else the base, which carries out the entity's operations from the design, in the order of the [lifecycle contract](../../docs/portable-application-lifecycle.md): the operation calls its hook (`this.beforeCreate(record, ctx)`), the base hook runs the Features' handlers, an override calls `super`, and the checks run on the record as the hooks left it. When the engine is made it loads them, one per entity, and gives each the handlers of the Features its design enables (`Feature.initHooks` → `entity.addHandler`). Every call gets a `Context` (`src/entity/Context.ts`): the principal, the transaction (reads and further operations in it), the logger, and what is running.

The code keeps one class or interface per file, named after it (`EntityClass.ts`, `LifecycleHandlers.ts`, `Store.ts`); a folder's `index.ts` only re-exports, and `types.ts` holds a folder's plain data shapes.

## The meta component (`src/meta/`)

**`loadApplication(specsDir)`** (`load.ts`) is its entry point, and the only one a client needs: an application with a design is loaded from its design (`loadModel`); one not yet designed is read from its requirements by the older readers (`requirements/`). It also says which (`source`). An invalid design is not passed over for the requirements: it does not load.

**`loadModel(specsDir)`** (`model.ts`) loads the design: it reads the application's model from its design alone (`specs/design/capabilities/*/design.json`, the [Capability Designs](https://github.com/AI-MDE/mde/blob/main/method/metamodel/design/capability-design.md), and `specs/design/authorization.json`), never a requirement. The design carries the meaning compiled from the requirements, so the model has everything a client shows and the engine enforces:
- entities with their titles, descriptions, attributes (business type, enum values, required, default), references by relationship name, label, states and transitions, operations, and rules (`precondition` and `constraint` evaluated by the engine; `code` kept for clients, carried out by the application's code);
- use cases (title, goal, steps, actors, operations), pages (with a dashboard's measures), rules by id, and roles with their titles (the Authorization's `roles`);
- the Authorization's grants applied.

Each design is validated against the Method's schema (the application's own Method copy, else the one the tools ship) with the validator the checks use (`json-schema.js`), and checked for references to what is not designed (an enforced rule, a referenced entity) and for anything designed twice. An invalid design does not load: `ModelError` lists every problem with its file. Where the model lives is this module's to know: moving it, or one day linking it to the requirements instead of carrying their meaning, changes `model.ts` only.

**Entity Classes** ([Entity Class](https://github.com/AI-MDE/mde/blob/main/method/metamodel/design/entity-class.md)) are loaded with the model by `loadApplication`: `app/classes/<Entity>.ts` (or `.js`), each exporting the functions its entity's `code` rules name as their `method`. A rule naming a function that is not there does not load.

**Features.** An entity's Features are the catalog's entity defaults and its design's, by their canonical id (aliases resolved through the Method's Feature catalog), on `entity.features`; the application's are the catalog's application defaults. `realization` says, for each entity and for the application, which of them the runtime realizes and which it does not. The runtime's realizations are in `src/features/`: audit trail, optimistic concurrency, soft delete, immutable record, and the design word `unique`. The engine itself realizes the state machine, aggregate transactions, role-based access, standard errors, partial update, restricted delete and last-write-wins, and the storage Features have nothing to do on a JSON store.

Besides the loader, the component holds what the model is evaluated with: the rule conditions (`conditions.ts`), the Authorization reader (`authorization-file.ts`), the relationships references imply (`relationships.ts`), and what enabled Features contribute (`features.ts`); and the application's other knowledge (`knowledge.ts`: architecture, role specs, the optional Feature catalog).

The requirement readers (`requirements/`) are the older way, kept for applications not yet designed and for the Workbench's capability pages, until every application has a design. They read an application's Specs into the model: entities (Markdown, as the Method writes them, or JSON; from ABE folders under each capability and from the legacy `requirements/entities/`), their Relationships tables, use cases, capabilities and their ABEs, roles, the architecture, the optional Feature catalog (`method/optional-features/catalog.json`), and the rule conditions (`conditions.ts`). Where they are is the loader's to know (`application.ts`: `specFolders` finds the folders, `loadEntitiesFrom` and `loadUseCasesFrom` load them as one model), so a client passes the application's requirements folder, not a list of folders; a folder not there yet is skipped, and an application with no entities loads an empty model. Entity names resolve across folders, so a relationship may cross between ABEs. Aspects contribute model elements at load time (`src/features/`: audit adds its `createdAt`, `createdBy`, … attributes).

## The engine (`src/engine/`)

Every read and change to an application's records goes through `createEngine({ entities, useCases, store })`:

- **A change is worked out on a copy**, checked, and only then stored: required values (on create, and when an update clears one), references to records that exist, the key not already in use, the entity's constraints, an operation's preconditions, and the caller's authorization. A refusal leaves nothing changed.
- **Transactions.** Each change runs in the store's transaction. A use case's steps run in one transaction: a failing step undoes the steps before it. A nested transaction is a savepoint.
- **Refusals carry their HTTP status and code** (`errors.ts`, the standard-errors Feature): 400 `invalid-input`, 403 `forbidden`, 404 `not-found`, 409 `conflict` (an id in use, a record still referenced, a stale version) or `duplicate`, 422 `business-rule`. A broken rule is refused with the refusal its operation's design gives it, naming the rule (`rule`). The HTTP body is `{ code, message, rule, error, violations }`. Anything else thrown is a fault, which the HTTP layer answers with 500.
- **Rules**, by kind:
  - a `precondition` must hold for the operations that enforce it;
  - a `constraint` and a `unique` rule hold on every change;
  - a `code` rule with a `method` is decided by its Entity Class function, for the operations that enforce it, including another entity's (the function is told which).

  Conditions include comparisons with a value or another attribute (`less`, `atMost`, `greater`, `atLeast`).
- **Features** take part in each change: their hooks may be async, read the store, and refuse. A Feature may keep a deleted record instead (soft delete), and hide records from lists.
- **Authorization** (`authorization.ts`) is the entity's Authorization table, operation by role, roles matched whatever their case, for every role the caller's principal holds: one role granting is enough. The development bypass skips it.
- **Users** (the `user-account` Feature, `src/features/UserAccountFeature.ts`): after each change to a record of an entity that applies it, its user is found or created and linked, in the record's transaction (`engine.users`, @omnibuilder/auth's `UserProvisioner`; an engine made without it keeps no users). The users are the store's documents (`users`), not an entity.
- **Custom operations** (neither CRUD nor a transition) are the Entity Class's method of the operation's name, `(record, ctx)`, after the operation's authorization and enforced rules; it changes records through `ctx.tx.run`, in the same transaction. A missing method stops the model from loading.
- **Labels** name a record by its display attribute(s), following a referenced display a bounded number of steps, so a display cycle still ends in a label.
- **The seed** (`seed.js`) loads through the engine, as the system, each record checked like any other create; a record the model refuses is skipped with a warning.

Not applied: a relationship's Cascade (recorded in the model; deleting a record still referenced is refused instead).

## The store (`src/store/`)

Storage only: records and their history, in memory, persisted to one JSON file after each committed transaction (written to a temporary file and renamed into place). Records go in and come out as copies. Its interface (`Store`) is what the engine uses; an SQL store (PostgreSQL or SQLite) is to come, behind the same interface.

## The HTTP API (`src/http/routes.ts`)

```text
GET    /model, /use-cases, /capabilities         the model
GET    /api/<Entity>[?attr=value]                records, each with _labels for its references
GET    /api/<Entity>/<id>                        one record, with _labels
POST   /api/<Entity>                             create (201)
PATCH  /api/<Entity>/<id>                        update
DELETE /api/<Entity>/<id>                        delete (204)
/api/<Entity>[/<id>]                             the same, without _labels
POST   /api/<Entity>/<operation>  { id, ... }    run an operation
GET    /history/<Entity>/<id>                    a record's changes
POST   /use-cases/<name>/run                     run a use case, as one transaction
```

The caller is the principal `RuntimeAuth` (`src/auth/`) gives for the request ([docs/authentication.md](../../docs/authentication.md)):

- `AUTH_MODE=local` (the default once an entity applies `user-account`): the session cookie or bearer token from `POST /auth/login`; a request about records with none is refused (401). The development bypass (`x-mde-bypass-authorization`) is honoured only with the token the server writes at start to `app/logs/.runtime-token`, which the Workbench reads.
- `AUTH_MODE=none`: the caller names itself by `x-actor` and `x-role`, trusted as sent, and `x-mde-bypass-authorization: 1` is the development bypass (a cross-origin page cannot send it). `createRoutes` given no `auth` serves this way.

The `/auth` routes (login, logout, me, the users) are @omnibuilder/auth's. Request bodies are limited to 1 MB (413). The runtime serves no files.

## Tests

- `test/contract/`: the HTTP contract (`SCENARIOS.md`): what callers rely on, and the defects the rewrite fixed.
- `test/*.test.js`: the model loader (entity Markdown, Relationships tables, use cases, capabilities, missing folders), authorization, the seed, the JSON store.
