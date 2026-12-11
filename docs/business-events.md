---
type: design
title: Business events
status: built and wired (@omnibuilder/runtime 0.6.0; the outbox and the consumers replaceable components since 0.8, `Component.EventOutbox`, `Component.EventConsumers`): the model loads `events` and `subscriptions`; the engine records in each outermost transaction's beforeCommit (and `ctx.events.record` for code); the Application holds the `events` component and starts delivery; the outbox is the store's documents (undone with the transaction on JSON and PostgreSQL); the read, retry and per-record routes of §7. Next: a dedicated PostgreSQL outbox, `POST /api/business-events` (external events), replay, and the notify/process/case consumers; the design's `events` and `subscriptions` in the Method (0.3.145)
date: 2026-10-18
---

# Business events

A **business event** is a fact that has happened, named in the past tense, that the business must recognize on its own: *Assignment Made*, *Leave Request Approved*, *Employee Left*. The Method already says what one is ([Business Event](https://github.com/AI-MDE/mde/blob/main/method/metamodel/requirements/business-event.md)) and how it must be recorded ([Business Event Recording](https://github.com/AI-MDE/mde/blob/main/method/architecture/business-events.md)): one shared recorder, in the same transaction as the change; an append-only journal; delivery kept apart from the fact; a transactional outbox for anything sent out. Here the two are one store, the **outbox**: append-only, written in the change's transaction, and read by the subscriptions.

This paper designs that on the MDE runtime, and the package a backend of its own (NestJS) uses for the same:

- the **design** declares the events, compiled from the requirements, as it declares rules;
- the **runtime records** each declared event that happens, in the transaction that made it happen, with no code;
- a **dispatcher delivers** recorded events from the outbox to the consumers subscribed to them, after commit, reliably, one sender per delivery; the recorder knows nothing of the consumers;
- the **consumers** are notifications, the process engine, case work, other systems, and the application's own code.

It is the piece [case work](case-work.md), [process management](Process_Management_Architecture.md) and the runtime's notifications ([runtime overview](runtime-application-architecture.md) §24) build on.

## 1. Concepts

| Term | Meaning |
|---|---|
| **Event type** | a declared business event: its id, subject, what produces it, the facts it carries, its version. In the design. |
| **Occurrence** | one time it happened: an id, the subject record, the facts, who and when. Recorded once, never changed. |
| **Outbox** | every occurrence, append-only, written in the transaction of the change that produced it: the record of what happened (the Method's business event journal) and what is to be delivered from (the Method's transactional outbox). Not the source of truth for any entity's state: this is not event sourcing. |
| **Subscription** | a reaction to event types: which events, a filter, what to do, and a position in the outbox. Declared in the design (`subscriptions`, by the capability that reacts) or registered at run time (the process engine). Added, paused or replayed without touching a business transaction or the event's declaration. |
| **Delivery** | one occurrence handed to one subscription: attempts, status, error. Written by the dispatcher when it delivers, never in the business transaction; never touches the occurrence. |
| **Consumer** | what reacts: a notification, the process engine, case work, a webhook, the application's own handler. |

**One outbox: the record and what is delivered from.** An outbox exists to give one guarantee: what was committed with the change is sure to be sent. Written in the change's transaction, and append-only, the outbox also is the record of what happened: one store, not a journal and a second queue. So the recorder writes the occurrence alone, unaware of who will consume it; the subscriptions read it, and adding a consumer later needs no change to what is recorded. What changes as delivery proceeds is kept apart, per subscription and occurrence (the deliveries), never on the occurrence.

A **consumer's own queue** is still right when its effect is another message: the notification consumer queues the email in its own transaction, and a sender delivers it. That queue is the consumer's, not the business transaction's.

```mermaid
flowchart LR
  REQ[[Business Event<br/>requirements]] -- compiled --> DES[[events in design.json]]
  DES --> REC
  subgraph TX["one transaction"]
    OP[an operation / a use case] --> REC[EventRecorder]
    REC --> J[(outbox: occurrence, seq)]
  end
  J -- after commit: each subscription's undelivered --> D[Dispatcher]
  S[(subscriptions)] -.-> D
  D --> N[Notifications]
  D --> P[Process engine]
  D --> C[Case work]
  D --> W[Webhook / other system]
  D --> H[Application handler]
```

## 2. In the design

The design keeps two things apart:

- **`events`: what happened.** The contract of a fact: its subject, what produces it, when, the facts it carries, its version. Owned by the capability that produces it, compiled from its requirements' Business Events. It says nothing about who reacts.
- **`subscriptions`: what happens next.** A reaction to one or more events: which, with what filter, and what to do. Owned by the capability that reacts (the one that sends the notification, runs the process, calls the other system), compiled from what its requirements say it does when something happens.

A producer never changes when a new reaction is added, and a reaction never reaches into the producer's design: the event's id is the only thing they share.

### Events: what happened

Each capability's `design.json` gets `events`, compiled from its requirements' Business Events (`events/<event>.md`) like its rules: the meaning carried, the trace kept by `realizes`.

```json
"events": {
  "assignment-made": {
    "realizes": "specs/requirements/capabilities/project-assignments/events/assignment-made.md",
    "title": "Assignment Made",
    "means": "An employee is committed to a project for a period.",
    "subject": "ProjectAssignment",
    "on": ["ProjectAssignment.create"],
    "facts": ["assigns", "belongsTo", "startDate", "endDate", "allocationPercent"],
    "version": 1
  },
  "employee-left": {
    "realizes": "specs/requirements/capabilities/employee-records/events/employee-left.md",
    "title": "Employee Left",
    "subject": "Employee",
    "on": ["Employee.update"],
    "when": { "endDate": { "condition": "present" } },
    "changed": ["endDate"],
    "facts": ["fullName", "endDate"],
    "version": 1
  }
}
```

| Field | Meaning |
|---|---|
| `subject` | the entity the event is about; its record is the occurrence's subject |
| `on` | what produces it: an entity's operation (`ProjectAssignment.create`, a transition `LeaveRequest.approve`, a custom operation `Employee.assignSkill`), or a use case (`use-case:assign-employee-to-project`), when it commits |
| `raisedBy` | `detected` (the default: the recorder finds it from the operation) or `code` (the operation's method raises it, with `ctx.events.record`, when it holds) |
| `when` | optional: a condition on the subject record as written, in the design's conditions (as a rule's `when`): whether it **happened** |
| `changed` | optional, on an update: only when one of these attributes changed |
| `facts` | the attributes carried, by name; a reference carries its id and its label |
| `version` | the contract version: a fact removed or changed in meaning is a new version |
| `source` | `internal` (the default: produced by the application) or `external` (posted by another system, §7) |

An event's id is unique in the application, so a subscription in another capability names it alone (`assignment-made`).

**Every event is declared, including the ones code raises.** An event that depends on what code decided (a custom operation's outcome, a total crossing a threshold over many records) is raised by the Entity Class's method, by name (§3), and declared here like any other, with the operation that raises it and `raisedBy: "code"`:

```json
"skill-assigned": {
  "title": "Skill Assigned", "subject": "Employee",
  "on": ["Employee.assignSkill"], "raisedBy": "code",
  "facts": ["skill", "level"], "version": 1
}
```

Nothing is recorded that the design does not declare: the outbox is the evidence, and every consumer depends on an event's contract. When the AI generates a custom operation's method that raises an event, it declares the event too (and its requirement's Business Event, when the requirement does not have it yet).

### Subscriptions: what happens next

The capability that reacts declares its reactions in its own `design.json`, compiled from what its requirements say happens when the event occurs (a use case it starts, a notification it sends, the other system it informs):

```json
"subscriptions": {
  "tell-the-employee-of-an-assignment": {
    "realizes": "specs/requirements/capabilities/notifications/notifications/assignment.md",
    "on": ["assignment-made"],
    "when": { "allocationPercent": { "condition": "atLeast", "value": 20 } },
    "do": { "notify": "tell-the-employee" }
  },
  "staff-the-project": {
    "realizes": "specs/requirements/capabilities/staffing/workflows/staff-project.md",
    "on": ["assignment-made"],
    "do": { "process": { "message": "AssignmentMade", "correlate": "belongsTo" } }
  },
  "offboard-the-leaver": {
    "realizes": "specs/requirements/capabilities/employee-records/use-cases/offboard-employee.md",
    "on": ["employee-left"],
    "do": { "case": { "type": "offboarding", "title": "Offboard {fullName}", "link": "subject", "children": ["Return equipment", "Revoke access"] } }
  },
  "inform-payroll": {
    "on": ["employee-left", "assignment-made"],
    "do": { "webhook": "payroll" }
  }
}
```

| Field | Meaning |
|---|---|
| id (the key) | stable: the subscription's delivery state is kept by it, so renaming it starts it again |
| `on` | the events it reacts to, by id, from any capability |
| `when` | optional: a condition on the occurrence's **facts**: whether this reaction applies (not whether the event happened, which is the event's own `when`) |
| `do` | exactly one action (§6): `notify`, `process`, `case`, `webhook`, `handler` |
| `from` | optional: `now` (the default: occurrences recorded from when the subscription is first seen) or `start` (every occurrence the outbox holds) |
| `active` | optional, `false` to pause it: occurrences wait, and are delivered when it is active again |

**The two `when`s differ:** an event's `when` decides whether the fact *happened* (an Employee update is *Employee Left* only when the end date is set); a subscription's `when` decides whether *this reaction* applies to it (only assignments of 20% or more are worth an email). The first is part of the contract every consumer relies on; the second is one consumer's choice.

**Components subscribe too.** The process engine subscribes at run time to the messages its deployed definitions wait for, and case work to its own events; their subscriptions are kept like the design's, by a stable id.

## 3. Recording

**One recorder, in the transaction.** The `EventRecorder` (a runtime component, the Method's `recordBusinessEvent`) records in the transaction's `beforeCommit`, from the transaction's data (`TransactionData`: every operation it carried out, with its records):

```mermaid
sequenceDiagram
  autonumber
  participant E as Engine
  participant EC as Entity Classes
  participant R as EventRecorder (beforeCommit)
  participant ST as Store
  E->>ST: begin
  E->>EC: the operations (create, update, transitions, custom)
  EC->>ST: write the records
  E->>R: beforeCommit(TransactionData)
  R->>R: for each operation, the events declared on it (on, when, changed)
  R->>R: plus the events the code recorded (ctx.events)
  R->>R: build each occurrence: id, type, version, subject, facts, actor, correlation, causation
  R->>ST: append to the outbox (with the next seq)
  E->>ST: commit: the change and its occurrences, or neither
  E-->>E: afterCommit: wake the dispatcher
```

- **Detected, not coded.** For each operation the transaction carried out, every event declared `on` it whose `when` holds on the record as written (and, on an update, whose `changed` attributes changed) is recorded. A use case's events are recorded when the use case's transaction commits.
- **Once per subject and transaction.** An event is recorded once for a subject record in one transaction, however many operations touched it (a create then an update in the same use case is one *Assignment Made*).
- **Custom operations are operations of the transaction.** The engine records a custom operation in the transaction's data as an operation of its own (its name, the record it ran on, its input and result), with the changes it made through `ctx.tx.run` as its children. So an event can be declared on the custom operation itself (`on: ["Employee.assignSkill"]`), on one of the changes it made (`on: ["EmployeeSkill.create"]`), or both; and the inner changes carry the custom operation as their cause.
- **From code, by name.** A method raises an event declared `raisedBy: "code"` with `ctx.events.record("skill-assigned", record, facts)`; it goes through the same recorder (validated against the declaration: the type, the operation that may raise it, the facts and their version), in the same transaction.
- **Undeclared is refused, early.** Raising an event the design does not declare, or from an operation it does not name, is a fault: the transaction rolls back and the log names the event. A check finds it before it runs: it reads the Entity Classes for `ctx.events.record("…")` and reports each name the design does not declare for that operation, as a missing method is reported.
- **Validated.** The facts must be the declared ones, of the declared version; a mismatch is a fault, not a refusal: the transaction rolls back and the log says why.
- **Part of the transaction.** If recording fails, nothing commits. If the transaction rolls back, nothing was recorded. The change and its events never disagree.
- **Unaware of consumers.** The recorder writes the occurrence only; who receives it is the subscriptions' business (§5).

**The occurrence** (the envelope, close to CloudEvents):

```json
{
  "id": "evt_01JAX…",
  "seq": 1042,
  "type": "assignment-made",
  "version": 1,
  "source": "hr-prototypex",
  "subject": { "entity": "ProjectAssignment", "id": "a7…", "label": "Research · 2026-03-01" },
  "occurredAt": "2026-10-18T14:02:11.204Z",
  "recordedAt": "2026-10-18T14:02:11.219Z",
  "actor": { "id": "u-7", "name": "Maya Chen" },
  "correlationId": "ff709b77",
  "causationId": "op:ProjectAssignment.create",
  "transactionId": "6251f02e",
  "data": { "assigns": { "id": "e2", "label": "Noah Park" }, "belongsTo": { "id": "p1", "label": "Apollo Rollout" }, "startDate": "2026-03-01", "allocationPercent": 60 }
}
```

- `correlationId`: the request's (as in the log), so one user action's events and log lines go together.
- `causationId`: what caused it: the operation, or the occurrence a consumer was reacting to (`evt_…`), so a chain of reactions can be followed.
- `actor`: the principal (a user, the engine's machine user, an agent).

## 4. Storage

The outbox, the subscriptions and the delivery state are the application's, in its store; only the outbox is written in the business transaction:

| | JSON store | PostgreSQL |
|---|---|---|
| Outbox | `events` in `data.json` | `mde_event_outbox (seq bigserial, id, type, version, subject_entity, subject_id, occurred_at, recorded_at, actor, correlation_id, causation_id, transaction_id, data jsonb)`; indexes on `seq`, `(type, seq)`, `(subject_entity, subject_id)`, `correlation_id` |
| Subscriptions | `subscriptions` in `data.json` | `mde_event_subscription (id, source, types, from_seq, active, created_at)`: `id` the design's key (or the component's), `source` `design` or the component |
| Deliveries | `deliveries` in `data.json` | `mde_event_delivery (subscription_id, event_id, seq, subject_entity, subject_id, status, attempts, claimed_by, lease_until, next_attempt_at, last_error, delivered_at)`, primary key `(subscription_id, event_id)`; indexes on `(status, next_attempt_at)`, `(subscription_id, subject_entity, subject_id, seq)` |
| Attempts | `attempts` in `data.json` | `mde_event_delivery_attempt (subscription_id, event_id, attempt, claimed_by, started_at, ended_at, outcome, error)`: every attempt, kept |

- **Append-only outbox.** The store's outbox interface has `append` and reads, and no update or delete. On PostgreSQL the runtime revokes `UPDATE` and `DELETE` on `mde_event_outbox` from the application's role when it creates the table.
- **Delivery state is apart, and written only by the dispatcher.** A delivery row exists once a dispatcher has claimed an occurrence for a subscription (§5): `running` (claimed, being sent), `delivered`, `skipped` (the subscription's `when` did not match), `failed` (to retry), `dead` (after the last attempt, or at once when its consumer gives up), `discarded` (an administrator set a failed or dead one aside, 0.20). An occurrence with no row for a subscription is not claimed yet. Never a `published` flag on the occurrence.
- **Every attempt is recorded,** with who sent it, when it started and ended, and its outcome or error: a failure is never only the last error on the row.
- **Subscriptions** are made from the design's `subscriptions` when the runtime starts (a new one from the current end of the outbox, unless it says `from: start`), and by a component at run time (the process engine for its messages). A subscription removed from the design is kept, inactive, with its delivery state.
- **Created by the runtime** when first needed, like `mde_history` and `mde_documents`; an application's migrations may create them instead.
- **Retention:** the outbox is kept; archiving old occurrences is an operations choice, not deletion by the runtime.

The store interface gains `appendEvent`, `events(query)`, the subscriptions, and the delivery operations (`claim(subscription, sender, lease, limit)`, `finish(delivery, outcome, error)`), implemented by both stores.

## 5. Delivery

**The dispatcher** (a runtime component; one or several, in one process or several) delivers, for each active subscription, the occurrences of its types not delivered yet. Each delivery is **claimed before it is sent**, in a transaction of its own that commits, so no two senders ever send the same delivery, and its outcome is recorded in another:

```mermaid
sequenceDiagram
  autonumber
  participant E as Engine (afterCommit)
  participant D as Dispatcher (sender id)
  participant ST as Store
  participant C as Consumer
  E->>D: wake: occurrences were recorded
  rect rgb(235, 242, 250)
  Note over D,ST: transaction 1: claim
  D->>ST: the subscription's next occurrences: no row yet, or failed and due, or running with an expired lease; the earliest per subject only
  D->>ST: their rows: status running, claimed_by me, lease_until now + lease, attempts + 1
  D->>ST: commit
  end
  loop each claimed delivery
    D->>ST: the occurrence
    D->>C: handle(occurrence), as the consumer's principal
    rect rgb(235, 242, 250)
    Note over D,ST: transaction 2: finish (only if still mine)
    alt handled
      D->>ST: delivered, delivered_at; attempt: ok
    else failed, or the lease ran out
      D->>ST: failed, last_error, next_attempt_at after a backoff (or dead after the last); attempt: the error
    end
    D->>ST: commit
    end
  end
  Note over D,ST: on start and on a timer it also claims what is due, and what a crashed sender left running
```

**The claim, on PostgreSQL**, is one statement per batch, so concurrent senders take different rows:

```sql
-- $1 subscription, $2 its event types, $3 its from_seq, $4 batch size, $5 this sender, $6 the lease
WITH due AS (                                   -- what this subscription has not finished, settled for a second
  SELECT o.seq, o.id, o.subject_entity, o.subject_id FROM mde_event_outbox o
  LEFT JOIN mde_event_delivery d ON d.subscription_id = $1 AND d.event_id = o.id
  WHERE o.type = ANY($2) AND o.seq >= $3 AND o.recorded_at < now() - interval '1 second'
    AND (d.event_id IS NULL                                            -- never tried
         OR (d.status = 'failed'  AND d.next_attempt_at <= now())       -- due again
         OR (d.status = 'running' AND d.lease_until   <  now()))        -- its sender died
    AND NOT EXISTS (SELECT 1 FROM mde_event_delivery e                  -- in order per subject:
          WHERE e.subscription_id = $1 AND e.subject_entity = o.subject_entity AND e.subject_id = o.subject_id
            AND e.seq < o.seq AND e.status IN ('running', 'failed'))    --   an earlier one is unfinished
), candidate AS (                               -- the earliest per subject only, so one batch never holds two of a subject
  SELECT DISTINCT ON (subject_entity, subject_id) * FROM due ORDER BY subject_entity, subject_id, seq
)
INSERT INTO mde_event_delivery (subscription_id, event_id, seq, subject_entity, subject_id, status, attempts, claimed_by, lease_until)
SELECT $1, id, seq, subject_entity, subject_id, 'running', 1, $5, now() + $6
FROM (SELECT * FROM candidate ORDER BY seq LIMIT $4) c
ON CONFLICT (subscription_id, event_id) DO UPDATE
  SET status = 'running', attempts = mde_event_delivery.attempts + 1, claimed_by = $5, lease_until = now() + $6
  WHERE (mde_event_delivery.status = 'failed'  AND mde_event_delivery.next_attempt_at <= now())
     OR (mde_event_delivery.status = 'running' AND mde_event_delivery.lease_until   <  now())
RETURNING event_id;
```

```sql
-- finish: only while this sender still holds it
UPDATE mde_event_delivery
   SET status = $3, delivered_at = CASE WHEN $3 = 'delivered' THEN now() END,
       last_error = $4, next_attempt_at = $5, claimed_by = NULL, lease_until = NULL
 WHERE subscription_id = $1 AND event_id = $2 AND status = 'running' AND claimed_by = $6
RETURNING event_id;     -- none: the lease ran out and another sender has it; the attempt is still recorded
```

- **One sender per delivery.** The claim commits before anything is sent. A row another sender claimed is not `failed` or expired, so the conflict clause leaves it alone; two senders racing for a new row conflict on the primary key, and only one insert or update returns it. On the JSON store the same states hold, claimed in its one-at-a-time transactions.
- **The lease.** A claim holds for `EVENT_LEASE_SECONDS` (default 60; a consumer that may take longer, a webhook with a slow partner, asks for more). A sender that crashes leaves its delivery `running`; once the lease has passed, another sender claims it again, as a new attempt.
- **Only the holder finishes.** The outcome is written `WHERE claimed_by = me AND status = 'running'`: a sender whose lease ran out, and whose delivery was claimed again, finds nothing to update, and the consumer's second handling is absorbed by its idempotency.
- **Every failure is recorded.** Each attempt is a row of its own (who, when, how long, the outcome, the error), and the delivery keeps `attempts`, `last_error` and `next_attempt_at`. A handler's exception, a timeout, a webhook's non-2xx answer, an expired lease: each is an attempt with its error.
- **Retries** with backoff (1 min, 5 min, 30 min, 2 h, … up to `EVENT_MAX_ATTEMPTS`, default 8), then `dead`: shown in the Workbench and the log at `error`, with a retry action for an administrator (which sets it `failed` and due now), and a discard (which sets it `discarded`, never tried again).
- **Giving up** *(0.20, from OWF)*: a consumer throws `DeliveryGiveUp` for a refusal no retry will change, and the delivery is `dead` at once. The webhook gives up on a 4xx answer, except 408 and 429; it sends the occurrence's `correlationId` as `X-Correlation-Id`.
- **In order per subject.** A subscription's deliveries for one subject record go in the order they were recorded: a later occurrence is not claimed while an earlier one for the same subject is `running` or `failed`. A `dead` one no longer holds the others back; it is reported. Different subjects go in parallel.
- **No gap.** "Not delivered" is an occurrence with no finished row for the subscription, from where it began, not a single "last seq" bookmark: on PostgreSQL two transactions may take `seq` 41 and 42 and commit in the opposite order, and a bookmark at 42 would never see 41. The claim reads only occurrences settled for a second, so one still committing is picked up on the next pass. The JSON store runs transactions one at a time and has no such gap.
- **At least once.** A consumer may still see an occurrence twice (it handled it, then its sender died before finishing): every consumer is idempotent by the occurrence's `id`.
- **Replay.** A subscription can be started, or restarted, from any `seq`: a consumer added later catches up on what happened, without anything recorded differently.
- **A consumer's failure never undoes the fact,** nor the change that produced it: the occurrence is recorded and stays.
- **A consumer that changes records** does so in a transaction of its own, as its own principal, through the same API and checks; the events that transaction produces carry the occurrence as their `causationId`.

## 6. Consumers

A subscription's `do` names one action; the runtime has one handler per action, and an application may add its own. The dispatcher checks the subscription's `when` on the occurrence's facts before it delivers; an occurrence it does not match is marked `skipped` for that subscription. Components subscribe themselves too: the process engine subscribes to the messages its deployed definitions wait for, so a new definition needs no change to the events' declarations.

| `do` | What it does | Configured |
|---|---|---|
| `notify` | tells a person: an email (in development, written to `app/logs/mail/`), later an in-app inbox | the name of one of the design's `notifications` (who: a path from the facts to an email, a role, a user; the subject and message, with placeholders for the facts) |
| `process` | correlates a BPMN message to the waiting process instance(s), or starts one ([process management](Process_Management_Architecture.md)) | `{ message, correlate }`: the message, and the fact or link that finds the instance; or `{ start }`: the process to start |
| `case` | creates a work item (with its children), or adds children to the work item linked to the subject ([case work](case-work.md)) | `{ type, title, link, children, assign }`, with placeholders for the facts; `type` is a classification's `code`; `assign` its typed assignments, `[{ type: "Responsible", to: … }]` |
| `webhook` | posts the occurrence to another system, signed (HMAC) | the name of a webhook: its URL and secret in `.env` (`EVENT_WEBHOOK_<NAME>_URL`, `_SECRET`) |
| `handler` | calls the application's own code, `(occurrence, ctx)` | the name of a method of the application's handler class; the model does not load when it is missing |

**The process engine and case work** are both consumers, so completing a user task advances its process this way: a process's user tasks are the children of its work item, and completing one records *Work Item Completed*, whose delivery to `process` tells the engine after commit (the transaction rule [case work](case-work.md) and [process management](Process_Management_Architecture.md) decided). Case work's events (*Work Item Created*, *Reclassified*, *Moved*, *Completed*, *Cancelled*, *Reopened*, *Assigned*, *Unassigned*, and *Comment Added*) are not declared by the runtime: they come from the Method's `case-work` Feature definition, expanded into the application's design when it is compiled ([case work](case-work.md) §6), and are recorded like the application's own.

## 7. The API

| Route | What | Who |
|---|---|---|
| `GET /events?type=&subject=&from=&to=&correlation=` | occurrences in the outbox, newest first, paged | the roles the design grants `events: read` (and the administrator) |
| `GET /events/<id>` | one occurrence, with its deliveries | the same |
| `GET /history/<Entity>/<id>/events` | the occurrences about one record | anyone who may read the record |
| `POST /api/business-events` `{ type, version, subject, data, correlationId?, causationId? }` | records an **external** event (`source: external`) another system reports; validated against its declaration, then delivered like any other; `Idempotency-Key` required, so a retried post records once | a principal granted `<type>: record` (a machine user of the other system) |
| `POST /events/subscriptions/<id>/deliveries/<event>/retry` | retries a dead delivery | the administrator |
| `POST /events/subscriptions/<id>/deliveries/<event>/discard` | sets a failed or dead delivery aside for good | the administrator |
| `GET /events/subscriptions`, `POST /events/subscriptions/<id>/replay { fromSeq }` | the subscriptions and their backlog; replay from a position | the administrator |

## 8. Authorization and privacy

- **Recording needs no grant of its own:** it follows from an operation the principal was already allowed to run.
- **Reading the outbox** is granted per role in `authorization.json` (`events: read`); a record's events follow the record's own read grant.
- **Facts are chosen, not copied:** only the declared `facts` are carried, never the whole record, so an event does not leak attributes a consumer should not see. A webhook gets only what the event declares.
- **Never a secret:** a password, a token or an attribute the design marks sensitive cannot be a fact; the design check refuses it.

## 9. Testing and evidence

- **A step** in the runtime's scenario phrases: `Then an assignment-made event is recorded for the ProjectAssignment, with allocationPercent 60`, and `Then no employee-left event is recorded`.
- **Coverage:** every declared event observed in the outbox at least once by a passing scenario (the Method's evidence rule: "a test that only checks an operation succeeded has not shown the event was recorded"); scenarios tagged `@event:<id>`.
- **Delivery in tests:** the dispatcher runs synchronously after commit in a scenario run, with consumers recorded rather than sent (mail to the run's folder, webhooks to a recorder), so a scenario can say `Then the employee is notified`.
- **Evidence:** `evidence/tests/events.md`, the occurrences each scenario produced.

## 10. In the runtime

| Component | Responsibility |
|---|---|
| `EventCatalog` | the declared events from the model, by type and by what produces them (meta) |
| `EventRecorder` | detects and records occurrences in `beforeCommit`; `ctx.events.record` for code |
| `EventOutbox` (store) | append and read occurrences; the subscriptions and their delivery state |
| `Subscriptions` | the design's `subscriptions` and those components register at run time; each one's filter and action |
| `Dispatcher` | claims each subscription's due deliveries (`running`, with a lease, committed), sends them, records each attempt and finishes them; after commit, on start and on a timer; retries; dead-letters; replays. Several may run at once |
| `ConsumerRegistry` | the handler per action (`do`): notify, process, case, webhook, handler |
| `Notifier` | the notification consumer: messages from the design, sent by email (or written in development) |

All are made by the composition root (`startRuntime`, later `Application`), replaceable in `configure(c)` like any component. The engine calls the recorder's `beforeCommit` once per outermost transaction, after the Entity Classes' own `beforeCommit` hooks, so an event sees every change they made.

**Configuration:** `EVENT_MAX_ATTEMPTS`, `EVENT_LEASE_SECONDS` (default 60), `EVENT_DISPATCH_INTERVAL_SECONDS` (the timer, default 30), `EVENT_SENDER_ID` (default: host and process id), `MAIL_*` (SMTP, production only), `EVENT_WEBHOOK_<NAME>_URL` and `_SECRET`.

## 11. On another stack

A NestJS backend uses the same design through a package, as it uses `@omnibuilder/auth`:

- **`@omnibuilder/events`**: `EventCatalog` (from the application's design), `EventRecorder` (called in the services' transactions, or from a transaction hook), `PgEventOutbox` (the same three tables), `Subscriptions`, `Dispatcher`, the consumer handlers, and a NestJS module that runs the dispatcher and serves the routes of §7.
- The same envelope, tables, routes and settings, so a prototype's consumers, webhooks and evidence carry over to the build.

## 12. In the Method

- **The Capability Design** gets `events` (§2), compiled from the requirements' Business Events; the design checks: every declared Business Event has its design entry; `on` names an existing operation or use case; `facts` are attributes of the subject (or, for `raisedBy: "code"`, declared facts of the event); no sensitive attribute is a fact; and, for `subscriptions`: every `on` names a declared event (of any capability); `when` reads only the events' declared facts; `do` names a configured action (a notification, a webhook in `.env`, a handler method that exists); a subscription of several events reads only facts they all carry; every event an Entity Class raises is declared, for the operation that raises it.
- **The Entity Class page:** a custom operation's method may raise declared events with `ctx.events.record`; the AI declares each one it raises.
- **The Business Event Feature** (requirements) adds what the design needs that the requirement may not say yet: the producing operation and the condition, in business terms. Its **consumers** (who reacts) are compiled into the reacting capabilities' `subscriptions`, not into the event: a use case started by an event, a notification, a workflow's message, another system informed, each in the requirement of the capability that reacts.
- **The `business-journal`, `outbox` and `notifications` optional Features** are realized by the runtime and `@omnibuilder/events`: the outbox is both the journal (append-only, the evidence) and the transactional outbox (nothing committed is lost to a failed send), with no second write in the business transaction; the `mde-runtime` stack lists them.
- **The scenario step and the coverage rule** (§9) in the testing Features.
- **The architecture topic** (Business Event Recording) names the realization: the recorder, the outbox and delivery tables, the dispatcher.

## 13. Decisions to make

1. **Detection by design or by code first?** Proposed: by design (`on`, `when`, `changed`), with code only for what code decides (`raisedBy: "code"`, from a named operation); never an undeclared event.
2. **The outbox on PostgreSQL:** the runtime's own tables (proposed), or the application's migrations always.
3. **Ordering:** per subject (proposed), or global per consumer.
4. **A new subscription's start:** from the current end of the outbox (proposed), or replaying everything recorded so far.
5. **Synchronous consumers:** may a consumer run inside the transaction (and refuse it)? Proposed: no; a rule that must refuse is a rule (or a `beforeCommit` hook), not an event consumer.
6. **External events:** accepted on `POST /api/business-events` only when declared `source: external`, with an `Idempotency-Key` (proposed).
7. **Event schema evolution:** a new `version` for a changed fact, with both versions declared while consumers move (proposed), or one version at a time.

## 14. Order of work

1. **The design's `events` and `subscriptions`** and their checks, in the Method and the meta component; HR-Prototypex declares its first events (*Assignment Made*, *Employee Left*). In the runtime, a custom operation becomes an operation of the transaction's data, with its changes as children.
2. **The recorder and the outbox** in the runtime (both stores), with the scenario step and coverage. Recording is required; this alone meets the Method's rule.
3. **Subscriptions and the dispatcher**, with the `handler` and `webhook` consumers.
4. **Notifications** (the runtime overview's §24 sketch, as a consumer).
5. **Case work's events (from its Feature, in the design), then the process engine** as consumers, so completing a work item that is a user task advances its process.
6. **`@omnibuilder/events`** for NestJS.
