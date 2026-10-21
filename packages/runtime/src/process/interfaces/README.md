# Process integration ports

Initial MDEX-owned contracts for BPMN Server integration. The existing `ProcessEngine` interface in `../ProcessEngine.ts` remains the engine port; do not create a competing engine contract.

- `ProcessDefinitionStore`: process definitions and declared events via `findEvents`.
- `ProcessInstanceStore`: runtime state and pending events (including timers) via the same `findEvents`.
- `ApplicationServiceProvider`: application API operations and user-activity notification. The app owns authentication, authorization, assignment, and execution of business operations.
- `LifecycleListener`: internal engine lifecycle notifications, not BPMN or business events.

Logging uses the existing logger abstraction, independent of persistence. Locking and scheduling remain engine implementation details until integration requires extracting ports. These are initial contracts, not a completed adapter.
