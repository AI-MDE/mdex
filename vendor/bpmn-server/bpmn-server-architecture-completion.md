# BPMN Server Architecture Refactoring — Completion Handoff

**Date:** 21 October 2026  
**Working repository:** `AI-MDE/mdex`  
**Branch:** `feature/process-engine-integration`  
**Upstream repository:** `bpmnServer/bpmn-server` — **do not open upstream PR until integration is complete**.

## Objective and acceptance criteria

Refactor the vendored BPMN Server into a reusable, independently deployable engine that can be embedded by MDEX **or** a non-MDEX application. Maintain compatibility with the legacy public API. The application owns authentication, authorization, business records, work items, assignments, and comments; BPMN Server owns process definitions and execution. Integration goes through narrow ports/adapters, not imports of application internals.

**Definition of done:** All items below implemented; TypeScript builds; existing regression tests pass; both test applications execute full workflows; recovery, locking, timers, failures, and backward compatibility verified. No unresolved architecture-related TODOs. Keep the upstream PR separate.

## Existing work (committed, but not validated)

- Vendored BPMN Server source at `vendor/bpmn-server/`, based on upstream commit `bc96da2ca7ef2292c985a0ef0e7e6de4f5e9731d`.
- Removed primary static singleton dependency; later restored `BPMNServer.getInstance()` and `BPMNServer.engine` as compatibility shims.
- Added asynchronous lifecycle subscriber interface (`src/interfaces/lifecycle.ts`) and subscription in `Listener`/`BPMNServer`.
- Changed cache to per-server instance; added `shutdown()` and timer cancellation; reduced several concrete imports.
- Added MDEX process ports under `packages/runtime/src/process/` and a delegating `BPMNEngineAdapter`.
- Created `apps/insurance` scaffold and `apps/bpmn-standalone` compatibility test scaffold.
- Added `.github/workflows/bpmn-integration-ci.yml` and lifecycle test.

**Warning:** These commits have **not** been demonstrated to compile or pass tests. Treat the code as work in progress; inspect all changes before building on them.

## 1. Engine and dependency inversion — required

- [ ] Make engine internals depend on **interfaces**, not `BPMNServer`, `DataStore`, `MongoDB`, or MDEX classes. Review `server/Engine.ts`, `server/ServerComponent.ts`, `engine/*`, `datastore/*` and circular `../index.js` imports.
- [ ] Keep composition at the server/configuration boundary. Factories in `IConfiguration` should supply `IModelsDatastore`, `IDataStore`, cache, delegate, script handler, logger and locking implementation.
- [ ] Remove `Engine.upgrade()`'s direct `ds.db.update(...)` call. Add a typed storage operation for updating instance definition/source under the same instance lock.
- [ ] Remove engine-visible `db`/`dbConfiguration` assumptions where feasible; make adapter-specific access private. Avoid a large breaking rewrite of legacy contracts: introduce typed ports and compatibility adapters.
- [ ] Preserve legacy `BPMNServer` constructor, `getInstance()`, static `engine` and existing configuration/delegate semantics. Mark legacy static access deprecated; ensure multiple instances operate independently. Document that the legacy static accessor selects the most recently constructed live server.

## 2. Persistence and locking — required

- [ ] Complete `IModelsDatastore` (definitions) and `IDataStore` (instances) interfaces so execution and timer logic use their public methods only. Keep `findEvents(query)` for definition events and pending instance events where applicable.
- [ ] Provide concrete MongoDB adapters behind those interfaces; support alternative adapters without changing engine code. Filesystem model storage must remain available for legacy standalone usage.
- [ ] Introduce a storage-independent lock port (e.g. `lock(id)`, `release(id)`), inject it via configuration; retain MongoDB `InstanceLocker` as an adapter. Avoid reliance on `process.env.SERVER_ID` as the only owner identity.
- [ ] Verify atomic acquisition, ownership-safe release, stale lock handling, and concurrent workers. Existing `InstanceLocker` catches **all** insert failures as lock contention; distinguish duplicate-key conflict from connectivity and other errors.
- [ ] Ensure instance save/load preserves version, source, tokens, pending items, business correlation and timer due dates. Verify restart resumes safely and does not duplicate work.
- [ ] Ensure model file save/rename/delete operations are awaited, atomic where possible, and handle missing optional SVG files consistently.

## 3. Application boundary and MDEX adapter — required

- [ ] Replace the current pass-through `packages/runtime/src/process/integration/BPMNEngineAdapter.ts` with a real driver translating the MDEX `ProcessEngine` port to BPMN Server operations (`start`, `get`, `cancel`, `message`, `signal`, `deploy`, `close`). Do not import MDEX into the vendored engine.
- [ ] Map process instance identifiers, definition versions, statuses, correlation/business references and idempotency keys. Implement or explicitly reject unsupported semantics; never silently discard version pinning or authorization context.
- [ ] Route service tasks/business operations through an application-owned `ApplicationServiceProvider` adapter. For external callbacks, use the application's authenticated API rather than direct engine-to-business imports or Node callbacks into application internals.
- [ ] Keep work items/user-task assignments in the application. On user-task lifecycle notifications, create/update the application work item; on completion, authorize through the application API before invoking the engine. Handle duplicate/replayed notifications idempotently.
- [ ] Separate **business events**, **BPMN process events** (message/signal/timer), and **internal lifecycle events**. Retain the existing engine emitter; avoid adding redundant buses and stores.
- [ ] Specify delivery semantics for callbacks and service tasks: retries, timeouts, idempotency, error reporting, and transaction boundaries. Do not assume exactly-once delivery across HTTP and persistence.

## 4. Lifecycle, timers and error propagation — required

- [ ] Review `BPMNServer` construction/startup for async failures; provide an awaitable readiness/initialization path while keeping legacy constructor behaviour.
- [ ] Ensure shutdown waits for in-flight execution where appropriate, cancels all owned timers, clears listeners and subscriptions, releases resources and closes persistence connections. Make shutdown idempotent.
- [ ] Remove remaining shared mutable static state (e.g. `Cron.timersFired`) or isolate it appropriately. Review other module-level/static caches.
- [ ] Timer recovery must query persisted waiting items/definitions on startup. Prevent duplicate scheduling within an instance **and** duplicate firing across multiple server processes (persistent locking/claiming required).
- [ ] Review `Cron.checkTimers()` (currently a no-op), timer rescheduling, overdue events, recurring timers, timer cancellation, and restart races.
- [ ] Preserve rejection of async listener failures; define whether one failing subscriber aborts execution or is reported independently. Avoid silent `console.log` catches and unhandled promise rejections.
- [ ] Check execution lock release in `try/finally` and asynchronous `noWait` paths; do not swallow errors by returning logger results.

## 5. Specific code risks to inspect first

- `vendor/bpmn-server/src/server/ServerComponent.ts`: getter types may not match `IBPMNServer` members (e.g. `cron`/`cache`); fix type compatibility.
- `vendor/bpmn-server/src/server/Engine.ts`: verify direct `Execution` import path; `exception()` now throws, changing previous return semantics; audit callers and double-release paths.
- `vendor/bpmn-server/src/server/Cron.ts`: remaining static counter, no-op `checkTimers()`, startup failure behaviour, callbacks and duplicate execution across processes.
- `vendor/bpmn-server/src/server/CacheManager.ts`: per-instance map fixed; check listener cleanup, `NoCacheManager`, and cache removal on exceptions.
- `vendor/bpmn-server/src/datastore/ModelsDatastoreDB.ts`: interface constructor type changed; verify inheritance, interface compliance, and return types.
- `vendor/bpmn-server/src/datastore/DataStore.ts` / `InstanceLocker.ts`: still tied to MongoDB internals; collection and ownership assumptions.
- `vendor/bpmn-server/src/server/BPMNServer.ts`: constructor starts cron without awaiting readiness; static compatibility and shutdown edge cases.
- `vendor/bpmn-server/src/server/Listener.ts`: asynchronous emitter invokes listeners manually; validate ordering, error policy and subscriber cleanup.
- `apps/bpmn-standalone/tests/legacy.test.mjs`: currently a shallow constructor test, **not** a full standalone workflow test.
- `apps/insurance`: scaffold only; verify actual executable MDEX workflow exists before treating as an integration test.
- CI workflow: inspect whether `npm test` requires external MongoDB or other services; provision test dependencies or split unit/integration jobs.

## 6. Two-application coordinated test plan

**Application A — MDEX insurance:** claim registration → coverage verification → assessment → settlement, including a real BPMN definition, application-owned work items, service operations through API adapter, lifecycle notifications and authorization.

**Application B — standalone:** independently construct BPMN Server using the **legacy** configuration/delegate/public API, deploy and run a comparable workflow, complete a user task, send a message/signal, restart, and finish. No MDEX runtime dependency.

Run once architecture implementation is complete:

1. Build vendored BPMN Server and MDEX packages; resolve all TypeScript errors.
2. Run upstream BPMN Server regression tests unchanged where possible.
3. Run both application E2E flows and verify equivalent BPMN outcomes.
4. Restart between wait states; verify persisted instances and timers recover.
5. Run concurrent instance/work-item operations; check lock ownership and duplicate suppression.
6. Exercise service API errors, listener errors, network failures, retry/idempotency and shutdown during activity.
7. Confirm multiple BPMN Server instances do not share cache, listeners, or timers.
8. Check standalone compatibility with original public constructor/configuration/delegate API.
9. Document observed failures and fix before merging; do not label tests passed unless run.

## 7. Deliverables and release sequence

- [ ] Finished source and adapter code on `feature/process-engine-integration`.
- [ ] Standalone and MDEX test applications with runnable workflows and instructions.
- [ ] Automated CI with reproducible build, regression and E2E commands.
- [ ] Updated architecture/compatibility docs and a concise migration guide.
- [ ] Record upstream source attribution/licence and changes intended for upstream extraction.
- [ ] Review completed branch; only then merge MDEX changes and prepare a **separate** upstream BPMN Server pull request.

## Suggested implementation order (without interim approvals)

1. Fix type/import regressions and close engine-to-database coupling.
2. Complete persistence and locking ports/adapters.
3. Implement real MDEX driver and application API boundary.
4. Complete lifecycle/timer recovery/shutdown/error semantics.
5. Perform architecture review for residual globals, concrete dependencies and compatibility.
6. Execute the coordinated two-application validation and resolve defects.

**Current status:** This is an implementation handoff/checklist, **not** a claim that the remaining architecture work has been completed.
