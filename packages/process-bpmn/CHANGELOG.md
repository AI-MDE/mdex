# Changelog: @ai-mde/process-bpmn

## 0.4.0 — 2026-10-22

- The instance is its work item: a process instance's id is its process work item's (`start` names it, the engine's `instanceId`), as a task's work item's id is its item's. Each side reaches the other by the one id; a work item runs one process (a second start on it is refused, 409).

## 0.3.0 — 2026-10-22

- Throw events: the delegate (`ProcessAppDelegate.messageThrown` / `signalThrown`) decides each one. Named after a business event the application declares as reported (`ApplicationEvents`, from `GET /events/types`), it is the application's: the item is marked, and the task sync reports it after the instance is saved (`POST /api/business-events`, `Idempotency-Key` `<instance>:<item>`), about the process's reference of the event's subject, with the event's declared facts. Named otherwise, it is the engine's own, delivered to the processes that catch it.
- `message()`: one receiver. The instance the correlation names, waiting for it; a correlation naming several waiting instances is refused (409); with none waiting, a start event's new instance.

## 0.2.0 — 2026-10-21

- `createProcessEngine(host)` (`RuntimeProcesses`): the adapter as the runtime installs it (`MDE_PROCESSES=bpmn`). The engine's state in the application's database: its PostgreSQL, or `process-engine.json` beside its JSON data (`FileDocumentStore`); `PROCESS_DATABASE_URL`, `PROCESS_TABLE`, `PROCESS_STORE=memory`. The application reached as the runtime's machine principal. A process's work item type: the `WorkItemType` whose `process` is its key; settings `PROCESS_WORK_ITEM_TYPE`, `PROCESS_TASK_TYPE`, `PROCESS_RESPONSIBLE_TYPE`, `PROCESS_CANDIDATE_TYPE`, `PROCESS_SYNC_SECONDS`.
- `definitions()` on the engine (the port's); its revisions are `engine.revisions`.
- `HttpApplicationApi`: identifying headers as credentials, a base URL known late, `processTypeOf`; `PostgresDocumentStore` takes a pg configuration.

## 0.1.0 — 2026-10-21

First release: the runtime's `ProcessEngine` port on BPMN Server (vendored, `@ai-mde/bpmn-server`).

- `BpmnProcessEngine`: start (idempotent by key), get, cancel, message (correlated by business reference), signal, deploy (immutable versions), completeTask, close; `BpmnProcessPlugin` for `Component.ProcessEngine`.
- Processes on the application's work items: the process work item with its named links; each user task a child work item with Candidate / Responsible assignments (`TaskSync`, at least once, effect once); ended and cancelled processes close their work items.
- Service tasks as application operations (`implementation="<Entity>.<operation>"`), over the application's HTTP API as the engine's own user (`HttpApplicationApi`: timeouts, retries of 5xx / 429 / no answer).
- The engine's state in the application's PostgreSQL (`PostgresDocumentStore`), MongoDB, or memory.
