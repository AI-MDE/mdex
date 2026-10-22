# BPMN Server Architecture Refactoring — Completion Handoff

**Date:** 21 October 2026 (completed the same day; status below)  
**Working repository:** `AI-MDE/mdex`  
**Branch:** `bpmn-integration` (from `feature/process-engine-integration`, merged with `authentication-users-custom-operations`)  
**Upstream repository:** `bpmnServer/bpmn-server` — **no upstream PR is open**; the changes intended for it are listed in [UPSTREAM.md](UPSTREAM.md).

## Status

Implemented and tested: the engine's ports and lifecycle, the MDE adapter (`packages/process-bpmn`, `@ai-mde/process-bpmn`), and both test applications, each run here on the storage it uses:

| Suite | Where | Result (2026-10-21) |
|---|---|---|
| Engine, in memory | `vendor/bpmn-server/test/` (24 tests) | pass |
| Engine, on MongoDB | `test/mongo.integration.test.mjs` (`BPMN_TEST_MONGO_URL`) | pass |
| Engine scenarios (bpmn-web's feature suite) | `test/scenarios` (313, 10 pending), MongoDB | pass |
| Adapter, in memory | `packages/process-bpmn/test/engine.test.js` (8) | pass |
| Adapter, on PostgreSQL | `test/postgres.integration.test.js` (2, `BPMN_TEST_PG_URL`) | pass |
| Application B, standalone (legacy API, no MDEX) | `apps/bpmn-standalone` (2), in memory and on MongoDB | pass |
| Application A, MDE insurance (runtime, HTTP, work items) | `apps/insurance` (1, end to end), in memory and on PostgreSQL | pass |
| Runtime (the port, the process consumer) | `packages/runtime` (136) | pass |

CI: `.github/workflows/bpmn-integration-ci.yml`, with MongoDB and PostgreSQL services. **Not done** is listed at the end.

## Objective and acceptance criteria

Refactor the vendored BPMN Server into a reusable, independently deployable engine that can be embedded by MDEX **or** a non-MDEX application. Maintain compatibility with the legacy public API. The application owns authentication, authorization, business records, work items, assignments, and comments; BPMN Server owns process definitions and execution. Integration goes through narrow ports/adapters, not imports of application internals.

**Definition of done:** All items below implemented; TypeScript builds; existing regression tests pass; both test applications execute full workflows; recovery, locking, timers, failures, and backward compatibility verified. No unresolved architecture-related TODOs. Keep the upstream PR separate.

## 1. Engine and dependency inversion — required

- [x] Engine internals depend on interfaces at the server and storage boundary: `Engine`, `Cron`, the data stores and the locker use `IDocumentStore`, `ILockManager`, `ICacheManager` (with `getInstance`), `IBPMNServer`; `Definition` takes `IBPMNServer`, the timer behaviour no longer imports `BPMNServer`. No module imports through a barrel any more (UPSTREAM.md §16).
- [x] Composition at the configuration: `documentStore`, `locker`, `definitions`, `dataStore`, `cacheManager`, `appDelegate`, `scriptHandler`, `logger`; a factory not given keeps its default.
- [x] `Engine.upgrade()` uses `IDataStore.updateInstanceSource`, under the instance lock.
- [x] `db` / `dbConfiguration` are deprecated, optional members of `IDataStore`; engine code does not read them.
- [x] Legacy constructor, `getInstance()`, static `engine`, configuration and delegate semantics kept; static access deprecated, documented (most recently constructed live server); independent instances tested.

## 2. Persistence and locking — required

- [x] `IDataStore` / `IModelsDatastore` used through their methods; `findEvents` kept.
- [x] Adapters: MongoDB (default), `MemoryDocumentStore`, and the MDE adapter's `PostgresDocumentStore`, through `documentStore`, without engine changes. Filesystem models (`ModelsDatastore`) kept for standalone use; the MDE adapter keeps definitions in the database (`ModelsDatastoreDB`).
- [x] Lock port `ILockManager` (`lock`, `release`, `claim`, `list`), injected by `locker`; `InstanceLocker` its adapter over any store; owner identity from `serverId` / `SERVER_ID` / host-pid-random.
- [x] Atomic acquisition (a unique key), ownership-safe release, stale takeover (`locks.staleAfter`), duplicate key told from other errors; two servers on one store tested (memory, MongoDB, PostgreSQL).
- [x] Save/load keeps version (now counted from 0, one per save), source, tokens, items, data (the business references in it), timer due dates; restart continues without duplicating work (tested on each store).
- [x] Model files written whole after parsing, awaited; a missing SVG is `null`.

## 3. Application boundary and MDEX adapter — required

- [x] The pass-through `BPMNEngineAdapter` is replaced by `@ai-mde/process-bpmn`'s `BpmnProcessEngine` (start, get, cancel, message, signal, deploy, completeTask, close), installed as an adapter plugin for `Component.ProcessEngine`. The vendored engine imports nothing of MDEX; the runtime keeps only the vendor-neutral port (its BPMN-specific interfaces folder is removed: the engine's own ports are the stores and the lock).
- [x] Mapping: instance ids; definition versions (immutable revisions `<key>@<version>`, a start pinned to its version, an undeployed version refused); statuses (`running`, `completed`, `cancelled`); work item and business references (on the instance, and as the process work item's named links); idempotency keys (a repeated start answers the first start's instance).
- [x] Service tasks name application operations (`implementation="<Entity>.<operation>"`), called through the application's API (`HttpApplicationApi`, signed in as the engine's own user), never imported.
- [x] User tasks are the application's work items: a child of the process work item, with Candidate / Responsible assignments; completing one (`Work Item Completed`, delivered to the runtime's `process` consumer after commit) advances the engine; a repeated delivery advances it once.
- [x] Business events (the application's outbox), BPMN events (messages, signals, timers: the engine's), lifecycle notifications (`onLifecycle`) kept apart; the engine's emitter kept, no new bus.
- [x] Delivery semantics: the task sync (engine state → work items) is at least once with a once effect (claimed, done, recorded; re-read every run); HTTP calls time out and retry 5xx/429/no answer, never another refusal; a service failure fails the engine call, the instance stays where it was saved, the outbox retries; no exactly-once is assumed (`TaskSync.ts`, `ServiceTasks.ts`, `HttpApplicationApi.ts`).

## 4. Lifecycle, timers and error propagation — required

- [x] `ready` / `BPMNServer.create` give an awaitable start; the constructor is unchanged for legacy callers.
- [x] `shutdown()`: idempotent; refuses new calls, waits for running executions (`shutdownTimeout`), cancels timers, clears listeners and subscriptions, closes connections.
- [x] `Cron.timersFired` is per server (`cron.counters`); no other shared mutable static state in the server layer.
- [x] Timer recovery from the store on start and every `timers.pollInterval`; scheduled once per key in a process, claimed once across processes; tested with two recovering servers.
- [x] `checkTimers()` re-reads the waiting timers; long delays stepped; cancellation per instance; a fired item timer checks its item still waits.
- [x] Error policy: delegate and emitter listeners abort as before; lifecycle subscribers isolated and reported; no swallowed errors or unhandled rejections in the server layer.
- [x] Locks released in `finally` and after handed-off (`noWait`) workers; errors thrown as themselves.

## 5. Specific code risks — inspected

All of §5 was inspected and is covered by the changes above: `ServerComponent` types, `Engine.exception` (throws the original error; the double release paths reduced to one `finally`), `Cron`, `CacheManager` (listener removed on shutdown, entry dropped on failure), `ModelsDatastoreDB`, `DataStore` / `InstanceLocker`, `BPMNServer`, `Listener`, the two test applications (now full workflows), CI (services provisioned).

## 6. Two-application coordinated test plan

1. [x] Build and type-check: engine, adapter, runtime.
2. [x] Upstream regression tests: bpmn-web's feature scenarios, moved into `test/scenarios` (`npm run test:scenarios`): 313 passing, 10 pending, on fresh and reused databases. Run first against upstream at the source commit and against npm's 3.0.1, they showed the CallTask scenario failing by timing on both; fixed here (UPSTREAM.md §11).
3. [x] Both applications' flows: the same claim definition, the same outcomes.
4. [x] Restart between wait states (both applications; the engine on each store); timer recovery (engine, memory and MongoDB).
5. [x] Concurrent completions of one task, two servers, each store: one advances.
6. [x] Service refusal, listener failure, storage failure, shutdown during a handed-off execution.
7. [x] Servers do not share cache, listeners or timers.
8. [x] Standalone compatibility with the legacy constructor, configuration and delegate.
9. [x] Observed failures fixed (listed in UPSTREAM.md); nothing is labelled passed that was not run.

## 7. Deliverables and release sequence

- [x] Source and adapter (`vendor/bpmn-server`, `packages/process-bpmn`, the runtime's `ProcessConsumer`).
- [x] Both test applications, runnable, with instructions (their READMEs).
- [x] CI: build, type-check, engine, adapter, both applications, on MongoDB and PostgreSQL.
- [x] Docs: [UPSTREAM.md](UPSTREAM.md), the adapter's README, docs/Process_Management_Architecture.md and docs/case-work.md (status), docs/bpmn-server-refactor.md.
- [x] Upstream attribution and licence, and the changes intended upstream: [UPSTREAM.md](UPSTREAM.md).
- [ ] Review the branch; then merge the MDEX changes, and prepare the upstream pull requests separately.

## Not done

- The Method: process mode in the work-items Feature (a process work item type's definition, the `process` subscriptions it would contribute), and the meaning of `do.process: {}` (a work item's completion) in the design schema's description.
- The runtime: Process Management HTTP routes (`/api/process-management/v1`); an `Idempotency-Key` the API honours (the adapter sends one); who may complete a task by its assignments (now by role); external business events from thrown BPMN events.
- The engine itself: nothing open. Its remaining architecture issues were fixed on 2026-10-21 (UPSTREAM.md §12–17: the security bypass per user, re-entrant calls refused, services bound, paged search on any store, no barrel imports, the registry of behaviours documented).
- Scripts in definitions run as JavaScript in the engine's process: accepted (definitions are deployed by the application, on its server; decided 2026-10-21).
