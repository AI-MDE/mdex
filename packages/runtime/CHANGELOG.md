# Changelog: @ai-mde/runtime

Earlier versions are described in docs/runtime-application-architecture.md (§25, the status).

## 0.13.0 — 2026-10-22

- The processes the design names are deployed at start (`ProcessDeployer.deploymentsOfDesign`): each capability's `design.json` `processes`, its BPMN file beside the design (the Method's Executable workflow Feature); `app/processes/processes.json` still deploys, and wins for the same key.

## 0.12.0 — 2026-10-22

- `POST /api/business-events`: an event another system or the process engine reports, one the design declares `source: external`; checked against its declaration (its version, its subject's record, its facts; a fact not given is the record's), recorded in the outbox and delivered like any other. An `Idempotency-Key` is required, so a retried report records once; the engine's principal and the administrator may report (`BusinessEvents.recordExternal`).
- `GET /events/types`: the declared events (id, subject, facts, version, source), for any signed-in caller.
- An event's `on` may name `process:<key>`, the process that reports it from a throw event (it is then `source: external`), as the Method's design schema now allows.

## 0.11.0 — 2026-10-21

Process mode in the runtime: an application gets it from its settings and design, with no code.

- `MDE_PROCESSES=bpmn` (or any package or file exporting `createProcessEngine(host)`): the runtime installs the process adapter (`ProcessAdapters`, `ProcessHost`), unless the application provides `Component.ProcessEngine` itself, and deploys `app/processes/processes.json` once it listens (`ProcessDeployer`; a deployed version never changes).
- The engine's principal: a machine token made at each start (`x-mde-machine-token`), with the role `PROCESS_ENGINE_ROLE` (default `processEngine`); Authorization applies to it; not a bypass, and no password in `.env`.
- `/processes` routes (`ProcessRoutes`): definitions (list; deploy, the administrator), instances (start, read, cancel, by the grants on the process's work item), messages and signals (the administrator). The port gains `definitions()`.
- A process's user task is completed only by whom it is assigned to (an active assignment to the caller's user, a role they hold, a record that is them); `Assignee` is the one rule for this and for "my work".
- `Idempotency-Key` on POST, PATCH and DELETE (`IdempotentRequests`): a repeat by the same caller to the same path gets the first answer (`Idempotent-Replayed: true`), kept in the store for a day.

## 0.10.0 — 2026-10-21

- Process mode: the `ProcessEngine` port gains `completeTask`; the `process` event consumer (`do: { process }`: `{ start }`, `{ message, correlate }`, `{}` on a work item's completion), built in, to whatever `Component.ProcessEngine` the application provides (@ai-mde/process-bpmn).
- The process engine is stopped before the API closes, since it calls it.
- Removed: the pass-through `BPMNEngineAdapter` and the BPMN-specific `process/interfaces` (the engine's own ports replace them).
