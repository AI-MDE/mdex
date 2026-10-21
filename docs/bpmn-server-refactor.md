# BPMN Server refactor in MDEX

Work on the feature/process-engine-integration branch. Bring the upstream source into this repository before modifying it. Keep upstream history and MIT attribution.

Refactor goals: remove process-wide uncaughtException handler; eliminate reliance on static BPMNServer.instance; inject server components; isolate data stores and application API; use lifecycle listeners for internal notifications; keep logging independent; preserve instance locking and timer semantics; avoid imports from MDEX into BPMN Server.

Application owns authentication, authorization, user assignments and business operations. Engine emits lifecycle notifications, not application business events.

Do not open an upstream pull request until integration tests pass and changes have been reviewed.

## Changes applied in MDEX

- Removed process-global exception handler and static BPMNServer singleton accessors.
- Made timer scheduler startup state instance-scoped, avoiding one server disabling another server's scheduler.
- Replaced server's generic event emitter with the dedicated Listener and exposed onLifecycle(listener), returning an unsubscribe function.
- Awaited asynchronous lifecycle subscribers.
- Changed ModelsDatastore to depend on IBPMNServer rather than the concrete BPMNServer class.

## Remaining before claiming completion

- Run TypeScript build and existing BPMN regression tests; no passing results have been established.
- Complete application API and database adapters and verify task execution, timer recovery and locking.
- Review remaining engine/elements dependency cycles and persistence coupling.
- Validate singleton removal against any legacy consumers relying on static accessors.

No upstream PR has been opened.
