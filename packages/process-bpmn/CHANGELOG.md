# Changelog: @ai-mde/process-bpmn

## 0.1.0 — 2026-10-21

First release: the runtime's `ProcessEngine` port on BPMN Server (vendored, `@ai-mde/bpmn-server`).

- `BpmnProcessEngine`: start (idempotent by key), get, cancel, message (correlated by business reference), signal, deploy (immutable versions), completeTask, close; `BpmnProcessPlugin` for `Component.ProcessEngine`.
- Processes on the application's work items: the process work item with its named links; each user task a child work item with Candidate / Responsible assignments (`TaskSync`, at least once, effect once); ended and cancelled processes close their work items.
- Service tasks as application operations (`implementation="<Entity>.<operation>"`), over the application's HTTP API as the engine's own user (`HttpApplicationApi`: timeouts, retries of 5xx / 429 / no answer).
- The engine's state in the application's PostgreSQL (`PostgresDocumentStore`), MongoDB, or memory.
