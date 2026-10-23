# @ai-mde/process-bpmn

The MDE runtime's process engine port (`ProcessEngine`), carried out by BPMN Server (vendored in `vendor/bpmn-server`). A process runs on the application's own work items ([case work](../../docs/case-work.md), Process); the engine reaches the application only through its API, as a user of its own; its state is in the application's database ([process management](../../docs/Process_Management_Architecture.md)).

## What a process is, in the application

| BPMN | The application |
|---|---|
| an instance | a **work item** of the process's type (`process: <key>@<version>`), **the same id** as the instance, its business references as named **links**; made by `start`, or given (`workItemId`; a work item runs one process) |
| a user task | a **child work item** (its id is the task's), `element` the BPMN id, `input` the process data; a **Candidate** assignment for each candidate group (a role) and user, **Responsible** for its assignee |
| completing a user task | the work item's `complete` (with its `output`): its *Work Item Completed*, delivered to the runtime's `process` consumer after commit, advances the instance once |
| a service task | an application operation: `implementation="<Entity>.<operation>"`, `POST /api/<Entity>/<operation>` with the instance's reference of that entity as `id`; an object answer merged into the process data |
| a message | `message({ messageKey, correlation })`, or a subscription `do: { process: { message, correlate } }`: one receiver, the waiting instance the correlation names (several: refused), else a start event's |
| a throw event | named after a business event the application declares as reported (`source: external`, `on: ["process:<key>"]`): reported to the application after the save (`POST /api/business-events`), about the process's reference of the event's subject; any other name: the engine's own, to the processes that catch it |
| the end, a cancellation | the process work item completed, or cancelled with its open tasks |

## Use

**With the MDE runtime, no code:** in the application's `.env`, `MDE_PROCESSES=bpmn`; its processes in `app/processes/`, with a manifest, `processes.json` (`{ "<key>": { "version": "1", "file": "<key>.bpmn" } }`); in its authorization, the grants of the role `processEngine`, the engine's (create, link, assign and cancel work items; the operations its service tasks call). The runtime installs the engine, deploys the processes when it starts, and serves `/processes`. The engine's state is in the application's database: its PostgreSQL, or `app/data/process-engine.json` beside its JSON data (the settings: `src/RuntimeProcesses.ts`).

**By hand**, in the application's `configure(c)` (another store, other credentials):

```ts
import { BpmnProcessPlugin, HttpApplicationApi, PostgresDocumentStore } from "@ai-mde/process-bpmn";

c.registerPlugin(BpmnProcessPlugin.create(async () => ({
  api: new HttpApplicationApi({ baseUrl: `http://127.0.0.1:${this.port}`, credentials: { email: ENGINE_EMAIL, password: ENGINE_PASSWORD } }),
  store: new PostgresDocumentStore({ pool }),               // or MongoDB (the engine's MongoDB adapter), or MemoryDocumentStore
  workItemTypes: { process: () => "ClaimHandling", task: () => "Task" },
})));
```

Deploy each definition (a version never changes; a changed definition is a new version), for instance in `onStart()`: `await (await this.get(Component.ProcessEngine)).deploy({ processKey, version, bpmnXml }, caller)`. The design's subscriptions start and advance processes:

```json
"subscriptions": {
  "claim-handling-starts":  { "on": ["claim-submitted"], "do": { "process": { "start": "property-claim" } } },
  "process-task-completes": { "on": ["work-item-completed"], "do": { "process": {} } },
  "payment-confirms-claim": { "on": ["claim-paid"], "do": { "process": { "message": "PaymentConfirmed", "correlate": "subject" } } }
}
```

[apps/insurance](../../apps/insurance) is the whole of it, with no code but its Entity Class, tested end to end.

## Guarantees

- **Idempotency:** a start with an idempotency key (a subscription's: the occurrence's id) answers the first start's instance; a repeated completion advances nothing; the task sync is claimed, done, recorded, and re-read on each run (after each engine call and every `syncInterval`), so a failed call to the application is done on a later run.
- **Versions:** an instance runs the source it started with; only the latest version's start events listen.
- **Concurrency:** one completion of a task advances it, across servers; a timer fires once across servers; locks are the engine's lock port, in the same store.
- **Failures:** HTTP calls time out and retry 5xx, 429 and no answer, never another refusal; a service refusal fails the engine call (the instance stays where it was saved, and the outbox tries the completion again).

## Tests

`npm test`: the port on the in-memory store, with a stand-in application (`test/engine.test.js`); on PostgreSQL with `BPMN_TEST_PG_URL` (`test/postgres.integration.test.js`). Build the engine first (`npm run build:bpmn` at the root).
