# MDE Process Management Capability

**Architecture decision and implementation plan**  
**Date:** 16 October 2026; revised 18 October 2026  
**Status:** Proposed architecture — review before implementation. Revised: the human work of a process (its user tasks, their assignment, the inbox, comments, business references) is [case work](case-work.md)'s data model; this paper is the engine's integration on it. **Built since (2026-10-20):** the runtime's vendor-neutral port, `ProcessEngine` (`packages/runtime/src/process/ProcessEngine.ts`: start, get, cancel, message, signal, deploy), with `Component.ProcessEngine` reserved for an adapter the application provides; the work items a process runs on ([case-work.md](case-work.md)); the business events that tell the engine a task completed ([business-events.md](business-events.md)). **Built since (2026-10-21, branch `bpmn-integration`, in review):** BPMN Server vendored and refactored for embedding (`vendor/bpmn-server`: storage and locks behind ports, independent servers, lifecycle, timers claimed across processes; [UPSTREAM.md](../vendor/bpmn-server/UPSTREAM.md)); the adapter `@ai-mde/process-bpmn` ([README](../packages/process-bpmn/README.md)): the port carried out on it, user tasks as child work items with their assignments, service tasks as the application's operations over its HTTP API as the engine's own user, immutable versioned definitions, the engine's state in the application's PostgreSQL (or MongoDB, or memory); the runtime's `process` consumer (start, message, a work item's completion advancing its task); the insurance test bed (`apps/insurance`) and a standalone one (`apps/bpmn-standalone`). Its record: [the completion handoff](../vendor/bpmn-server/bpmn-server-architecture-completion.md). **And in the runtime (0.11.0):** `MDE_PROCESSES=bpmn` installs the engine with no application code and deploys `app/processes`; the engine is its own principal (a machine token per start, the role `processEngine`); the routes of §4 at `/processes` (not `/api/process-management/v1`, which the entities' `/api/<Entity>` would shadow), authorized by the grants on the process's work item; a task completed only by whom it is assigned to; `Idempotency-Key` honoured. Not yet: the Method's process mode; external business events from thrown BPMN events. Scripts run in the engine's process: accepted (2026-10-21).

## 1. Executive decision

Process Management is an **optional, shared MDE application capability**. It encapsulates an embedded **BPMN Server** engine. No application module calls the engine directly. Application clients and business capabilities invoke the **Process Management API**; the Process Management capability translates those calls into BPMN Server engine operations.

When BPMN Server needs business data or must perform a business operation, it **calls an application API**. It must not invoke application business services through direct Node.js callbacks, imported business modules, or mutable engine context. An implementation adapter *inside the Process Management boundary* may implement BPMN Server's required interfaces and perform outbound HTTP API calls. This adapter is infrastructure, not a backdoor to business code.

The **application owns process definitions and execution persistence**, in its own database. BPMN Server uses configured datastore/definition adapters. Process definitions are authored as native **BPMN XML** in the canonical application model and deployed into the application database; there is no second independent process specification. Git versions authored model files; runtime instance state is database-managed. Running instances must remain pinned to a deployed definition version.

**Interpretation:** “BPMN Server stores no information” means *no independently owned durable store*. It still requires state, locks, timer metadata, and access to persistence through adapters; it can keep transient execution state in memory.

**One data model and one list of work (decided 2026-10-18).** A process runs on [case work](case-work.md): a process instance is a **work item** of a process type (`process: <key>@<version>`), its business references are the work item's named **links**, and each user task is a **child work item** of it, with its assignments (`Responsible`, and `Candidate` for its candidate users and groups), its form `input` and `output`, and its comments. People see one list of outstanding work, whatever created it, and complete a process task as they complete any work item. The engine creates and moves those children, through the application's API, as a principal of its own; it keeps no second store of tasks. What remains the engine's own is its execution state (tokens, gateways, timers, locks, the deployed definition version), kept by its adapter in the application's store, keyed by the process work item.

**On the MDE runtime,** Process Management is a runtime component, like case work, configured by the application's design; on a stack with its own backend (NestJS), it is a module of that backend with the same API.

## 2. Boundaries and allowed call paths

```text
UI / integrations / business capabilities
                 |
                 v
           Application API
                 |
                 v
      Process Management Capability
      - stable public contracts
      - authorization / validation
      - mapping and correlation
      - BPMN engine adapter
                 |
                 v
          Embedded BPMN Server
                 |
         (outbound API client)
                 v
           Application API
                 |
       Business capabilities

BPMN Server -> datastore/definition adapters -> application DB
Business capabilities -----------------------> application DB
```

**Allowed:** Application API → Process Capability → engine; engine → application API for business reads/commands/events; engine → designated persistence adapters → app database for workflow-owned state. **Forbidden:** any other component → engine internals; engine → direct business service import/callback; business code → direct mutation of workflow tables; engine → direct writes to domain tables.

**API means contract plus a controlled transport.** For the first implementation, use actual HTTP/JSON over a loopback/internal URL for engine-originated business operations; this enforces the chosen boundary even in one Node.js process. Authentication, authorization, idempotency, tracing, timeout, retry, and circuit-breaker policies still apply. Engine-internal notifications are not a license for direct business callbacks.

## 3. Canonical model mappings

| BPMN element | MDE element | Mapping |
|---|---|---|
| Service Task | Business operation / API operation | Invoke published operation through outbound API adapter |
| User Task | A case-work **child work item** of the process work item | The engine creates it through the application's API (`type`, `element`, `input`, and its `Responsible` and `Candidate` assignments); people complete it as a work item (`complete`, with `output`); the engine advances after commit. The work item is the one task record: no engine item table is read as an inbox |
| Catch / throw Event | Business event | Subscribe/correlate or publish through application event contracts; distinguish message correlation from broadcast signals |
| Data Object / process variables | Typed business-entity reference | The case's named links (`purchaseOrder` → `{entity, id}`); process variables carry the reference, and business data is resolved via the application read API |
| Process definition | Native BPMN XML within MDE model | One canonical source; deploy immutable revisions |
| Process instance | A case-work **work item** of a process type (`process:<key>@<version>`), plus the engine's execution state | The work item is the instance as people see it (links, children, comments, status); the tokens, gateways, timers and locks are the engine's, persisted through its adapter, keyed by the work item. A sub-process is a child work item of its own process type |

**Read and write rule:** Conditions may read permitted business data; writes use defined API operations with all normal validation and authorization. Process variables can hold a snapshot or reference; the model must state which, with explicit consistency semantics.

## 4. Proposed Process Management API (MDE-owned, not BPMN Server's API)

Base path: `/api/process-management/v1` (illustrative canonical contract). Every mutating request accepts `Idempotency-Key` and a caller identity; responses include `correlationId`. Standard errors: `400` bad input, `401/403` auth, `404` missing, `409` invalid transition/duplicate conflict, `422` model or rule violation, `503` temporarily unavailable.

| Method + path | Contract / behavior | BPMN Server mapping |
|---|---|---|
| `POST /process-instances` | Start `{processKey, definitionVersion?, workItemId?, businessRefs?, input?}` → `{instanceId, workItemId, status, version}`: creates the process work item (or attaches the process to `workItemId`), its `businessRefs` as named links, in one transaction | `api.engine.start(modelName,data,user,options?)`, after commit |
| `GET /process-instances/{id}` | Fetch status, version, business references, active items | `api.engine.get` / data query |
| `GET /process-instances` | Filter by process, status, business object, dates | `api.data.findInstances` |
| `POST /process-instances/{id}/cancel` | Cancel instance (authorized, audited) | **Gap: verify cancellation engine API**; do not implement as `deleteInstances` |
| *(tasks)* | **Served by case work**, not by this API: the inbox is my active assignments, of any type including `Candidate`, to me, a role I hold or a record that is me ("my work", `GET /work`); a task is a work item (`GET /api/WorkItem/{id}`); it is completed by the work item's `complete` and assigned by its `assign`, which the engine is told of after commit | `api.engine.invoke` / `api.engine.assign`, called by the engine adapter from the outbox, never by a client |
| `POST /messages` | `{messageKey,correlation,businessRefs?,payload?}` → matched instances | `api.engine.throwMessage(messageId,data,messageMatchingKey,user?,options?)` |
| `POST /signals` | `{signalKey,payload,scope?}` | `api.engine.throwSignal(...)`; confirm broadcast semantics |
| `GET /process-definitions` | List deployed models and versions | `api.model` / definitions listing |
| `GET /process-definitions/{key}/versions/{version}` | Read deployed immutable BPMN XML and metadata | model store adapter |
| `POST /process-definitions/deploy` | Privileged release-only action; validate, version, persist | definitions `save`/`load` adapter, model validation |
| `GET /process-instances/{id}/history` | Timeline of state changes, events, task transitions | Workflow persistence / audit projection |

**Deferred:** restart at checkpoint, timer administration, process migrations, compensation administration, bulk operations. These must be designed against real engine semantics, not invented engine method names.

### Example calls

```http
POST /api/process-management/v1/process-instances
Idempotency-Key: req-884
Content-Type: application/json

{"processKey":"PurchaseOrderApproval","businessRefs":{"purchaseOrder":{"entity":"PurchaseOrder","id":"PO-567"}},"input":{"requestedBy":"EMP-89"}}
```

```http
POST /api/process-management/v1/tasks/T-123/complete
Idempotency-Key: task-T-123-action-1
Content-Type: application/json

{"input":{"decision":"approved","comment":"Within limit"}}
```

### Internal application API used by BPMN Server

The engine adapter acts as an authenticated *machine caller*. Exact routes can reuse MDE's generated business APIs; they must **not** expose engine-specific JavaScript callback contracts. Example: `GET /api/purchase-orders/PO-567` to read, `POST /api/purchase-orders/PO-567/approve` to act. The BPMN mapping stores `{operationId, requestMapping, responseMapping}` as engine metadata referencing an existing MDE operation, not as a second implementation. For thrown workflow events, the adapter records a business event through the application's event contract ([business events](business-events.md): `POST /api/business-events` with `{type, version, subject, data, correlationId, causationId}`, declared `source: external`); catch events and messages are the `process` consumer of recorded business events, correlated by the declared fact or link.

## 5. Persistence and versions

Two adapters are needed because BPMN Server exposes **separate** runtime and model persistence contracts:

1. **Runtime datastore adapter** implementing `IDataStore`: save/load/find instances/items, archive, locking/concurrency, checkpoint handling, and query behavior.
2. **Definitions adapter** implementing `IModelsDatastore`: load/save/list BPMN XML and compiled model metadata; event index/rebuild and version resolution.

Suggested *logical* schema (not a claim about the engine's present physical schema):

- `process_definitions(process_key, version, bpmn_xml, checksum, deployed_at, status)`
- `process_instances(instance_id, work_item_id, process_key, definition_version, status, data, started_at, ended_at)`: the business references are the work item's links
- *(no `process_items` table read as tasks)*: each user task is a case-work work item; the engine's own item state (what its datastore contract needs: item ids, tokens, element state) is kept in `process_instances.data`, with the work item's id for each user task
- `process_locks(instance_id, owner, lease_until, version)`
- *(no `process_events/outbox` of its own)*: events go through the application's business event outbox, read by subscriptions ([business events](business-events.md): `mde_event_outbox`, `mde_event_subscription`, `mde_event_delivery`); the process engine subscribes to the messages its deployed definitions wait for, one consumer among others
- `process_history(id, instance_id, item_id, action, timestamp, actor, payload)`

**Important:** the current BPMN Server runtime persists more than flat task rows (tokens, item state, execution logs, etc.); adapter design must preserve all required serialized fields. A relational projection for query convenience must not replace the full canonical execution representation unless tests prove compatibility. Because MDE commonly uses PostgreSQL, target an application-owned PostgreSQL adapter, but verify transactional, locking, timer, archive, restart, and crash recovery behavior. The engine's documented default is MongoDB and this migration is real engineering work.

## 6. Findings from BPMN Server documentation and source

Reviewed public docs and `bpmnServer/bpmn-server` source indexed at commit `bc96da2` (repository default-branch search result; verify branch head before implementation):

| Observed existing capability | Evidence | Implication |
|---|---|---|
| Configurable dependency factories: `definitions(server)`, `dataStore(server)`, `appDelegate(server)`, `scriptHandler(server)` | `src/interfaces/common.ts`; `src/common/DefaultConfiguration.ts` | Good extension seam for application-backed persistence and API adapter |
| `IDataStore` and `IModelsDatastore` are distinct interfaces | `src/interfaces/datastore.ts` | Must implement **both** for full application ownership |
| Service tasks currently resolve `getServicesProvider()` and invoke a JS function, or fallback to `serviceCalled()` | `src/elements/Tasks.ts` | Violates strict API-only business interaction **unless replaced/configured** with a single HTTP-backed service dispatcher; direct callback is an internal adapter hook, never direct domain code |
| JavaScript model scripts/listeners can call `appServices` or evaluate expressions | BPMN scripting documentation; `src/elements/Tasks.ts` | Stronger enforcement needed: prohibit arbitrary access to application modules and unmanaged side effects; restrict expressions to pure reads / carefully controlled context |
| `api.engine.start`, `invoke`, `assign`, `throwMessage`, `throwSignal` exist | `IAPIEngine` docs, API summary | MDE facade can map most first-class operations without rewriting engine |
| Instances, items and models are durable; MongoDB is default; locks also stored | Data docs | Single app DB requires an adapter and equivalent concurrency behavior |
| Engine events and app delegate hooks already exist | Workflow execution docs; `DefaultAppDelegate.ts` | Route outward effects through an API publisher/outbox, not application callbacks |

### Source links

- Repository: https://github.com/bpmnServer/bpmn-server
- API reference: https://bpmnserver.github.io/docs/api/interfaces/IAPIEngine/
- Service API summary: https://bpmnserver.github.io/docs/api-summary/
- Integration/configuration: https://bpmnserver.github.io/docs/customization/ and https://bpmnserver.github.io/docs/setup/
- Persistence: https://bpmnserver.github.io/docs/data/
- Service task behavior: https://bpmnserver.github.io/docs/examples/serviceTask/
- Scripting: https://bpmnserver.github.io/docs/scripting/
- Source: https://github.com/bpmnServer/bpmn-server/blob/bc96da2ca7ef2292c985a0ef0e7e6de4f5e9731d/src/interfaces/datastore.ts
- Source: https://github.com/bpmnServer/bpmn-server/blob/bc96da2ca7ef2292c985a0ef0e7e6de4f5e9731d/src/elements/Tasks.ts
- Source: https://github.com/bpmnServer/bpmn-server/blob/bc96da2ca7ef2292c985a0ef0e7e6de4f5e9731d/src/interfaces/common.ts

## 7. Required changes by codebase

### A. MDE method / meta-model

- [ ] Add optional `Process Management` capability and model catalog metadata.
- [ ] Treat `process` as a first-class model concept whose source is native `.bpmn` XML, not duplicated JSON control-flow.
- [ ] Define typed business-object references, task-to-operation mapping, and event-to-business-event mapping.
- [ ] Define architecture gates: exclusive engine ownership; outbound API-only; no direct business callback/import; no direct domain table writes.
- [ ] Implement static verification: BPMN task operation IDs exist; event contracts exist; referenced entities/fields exist; gateway expressions are permitted; no forbidden code imports.
- [ ] Add release steps: BPMN validation, immutable deployment, compatibility checks for running versions.

### B. Generated MDE application

- [ ] Add shared `ProcessManagement` module with stable API and BPMN-adapter interface.
- [ ] Add routes for process instances, tasks, messages/signals, definitions, audit/history.
- [ ] Run user tasks as case-work work items (children of the process work item): the engine adapter creates, assigns and completes them through the application API; the inbox is case work's list (no engine item table read as tasks, and no second task store).
- [ ] Build app-owned workflow persistence schema and migration.
- [ ] Add `IDataStore` / `IModelsDatastore` adapters against app persistence.
- [ ] Add engine-originated authenticated HTTP client for business operations and reads.
- [ ] Add event dispatcher/outbox, correlation, idempotency and retries.
- [ ] Add authorization for task assignment/completion and process administration.
- [ ] Include observability (trace IDs, execution history, dead-letter handling, stuck timers).

### C. BPMN Server package / fork — **investigate before changing core**

- [ ] Prototype using existing configuration factories and `AppDelegate`/`IServiceProvider` adapter; this may require **no core patch** for outbound service tasks.
- [ ] Verify whether current model scripts/listeners can bypass the API-only boundary. Consider restrictive engine mode / custom script handler / linter / model validation.
- [ ] Verify the model-store versioning contract: current `load(name)` API may need alias/version resolution when old and new instances coexist.
- [ ] Verify engine datastore's assumptions about Mongo query operators, locks, tokens, saved state and timer event indexing; adapt PostgreSQL backend or patch abstraction gaps.
- [ ] Verify cancellation behavior and add/use a safe engine command if missing (never equate deletion with cancellation).
- [ ] Validate event callbacks, message/signal correlation, failure propagation and retry semantics.
- [ ] Determine whether synchronous reentrant engine calls need a queue to prevent nested transitions.

## 8. Verification and acceptance tests

1. A service task invokes a **real internal HTTP endpoint**; application business methods cannot be imported or directly called from the engine.
2. An API `completeTask` call advances the process once, even if retried with the same idempotency key.
3. A business event correlates to the correct instance; unrelated instances are not advanced.
4. A user task appears in the one list of work as a **child work item** of the process work item, next to ad-hoc work items; completing it there advances the process exactly once, and no other task record exists.
5. Engine restart resumes a waiting process without losing task input, timers or references.
6. Two concurrent completions cannot both transition the same task; locks are released after crash/recovery.
7. Running instances continue using their original deployed process-definition version after a new deployment.
8. API authorization is enforced for engine-originated business calls and human task operations.
9. A failure between business commit and workflow event delivery is recoverable through durable outbox/retry.
10. Prohibit application-module imports or direct business-service callbacks in engine extension code; a test fails if introduced.

## 9. Implementation sequence

**Phase 1 — Interfaces and feasibility:** freeze public MDE API; build thin facade wrapping existing engine `start`/`invoke`/`assign`/`throwMessage`; test HTTP-backed service task with zero application service imports in engine.

**Phase 2 — Persistence:** implement `IDataStore` plus `IModelsDatastore` for the application's database, test locks, timers, restart and multi-worker execution.

**Phase 3 — Model integration:** add process-model references and validation; versioned deployment from Git-authored BPMN; bind business references and events.

**Phase 4 — Productization:** inbox, history, security, monitoring, failure recovery, architecture rules, integration and migration tests.

## 10. Open decisions

- **HTTP requirement:** this document assumes actual HTTP for engine-originated business operations. Confirm if transport-independent API contracts may eventually replace HTTP.
- **Database:** PostgreSQL application-owned store is the leading option, but adapter compatibility must be proven.
- **Runtime process versions:** decide how BPMN Server resolves the exact deployed model version on resume.
- **Scripts:** allow only side-effect-free gateway expressions, or support sandboxed scripts that can call a controlled API proxy?
- **Transaction model (decided 2026-10-18):** completing a process task commits the work item, its business change and the *Work Item Completed* occurrence in one application transaction; after commit the engine is told, advances, and creates the next tasks in transactions of their own. A failure to advance is retried from the outbox and shown on the process work item; it never undoes the completed work.
- **Cancellation:** confirm engine-level cancellation semantics before exposing a production endpoint.

**Architectural rule (proposed):** *The Process Management Capability exclusively owns the BPMN engine. Application components call the Process Management API; engine-originated business interactions use published application APIs; runtime persistence uses designated workflow adapters against the application database. No direct Node.js business callbacks or alternative durable workflow database are allowed.*

## 11. Process mode in the Method: the plan (2026-10-22)

**Decided:** the AI authors the BPMN, in Design, from the workflow the requirements describe, as it writes `design.json` from the entities; the Method says what a good definition is, and the verifier proves it realizes the workflow. A process's events: a throw event named after a business event the design declares (`on: ["process:<key>"]`, `source: external`) is reported to the application; any other is the engine's own; a message has one receiver, a signal many.

| Stage | What it says | Status |
|---|---|---|
| Requirements | a workflow is executable: the `executable-workflow` Feature (`executable: true`; each step a person's, the system's, or a wait; outcomes, alternatives, reported events) | built (Method 0.3.155, preview) |
| Architecture | the engine is a stack decision (BPMN Server through `@ai-mde/process-bpmn`; its state in the application's database), an ADR the Target asks for when a workflow is executable | built (Method 0.3.155) |
| Design | the rules the AI follows to write `specs/design/capabilities/<capability>/processes/<key>.bpmn` from the workflow: a user task from a role's step (its candidate group a declared role), a service task from a system step (`implementation="<Entity>.<operation>"`, a declared operation), a message catch from a **Waits** step (a declared event), a timer from a deadline (an ISO duration), an exclusive gateway from the alternatives (conditions on process data only, one default), an end event per outcome; no script tasks unless an ADR allows them | built (Method 0.3.155) |
| Design | `design.json`'s `processes` (key, version, the workflow it realizes, its file); derived from it, as Authorization is from use cases: the subscriptions that start and advance it, the work item type that binds it, the engine role's grants | built (the schema's `processes`; the grants by `mde authorization`, tools 0.3.224; the subscriptions written by the designer, checked) |
| Compile | the diagram's layout added by a tool (`bpmn-auto-layout`), never by the AI | not built (the process is written without one) |
| Verification | it deploys (the engine parses it); it realizes the workflow (every step, wait, deadline, outcome, and nothing more); its references are real (roles, operations, events, work item types); it is complete (every path ends, gateways have a default); it is wired (start, task completion, a message subscription per wait, the grants); its version moves when it changes; process scenarios walk the happy path and each alternative | built: the six checks (tools 0.3.224); not yet: the version against the deployed one, process scenarios |
| Runtime | deploy the design's processes (`specs/design/capabilities/<capability>/processes/`), `app/processes/` an override | built (runtime 0.13.0) |
| Design | the events a process reports: `on: ["process:<key>"]`, `source: external` | built (Method 0.3.154, runtime 0.12.0) |

**Order:** the Requirements Feature; the Architecture decision; the Design rules; the checks (the Method's steps, the tools); the runtime's deployment from the design. The first application through it: `samples/insurance` (its `claims/workflows/`).
