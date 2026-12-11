---
type: roadmap
title: MDEX roadmap
status: current (2026-12-10)
---

# MDEX roadmap

What is next for the MDE runtime and its packages, in the order proposed. Each item links its design when there is one; the [runtime overview](runtime-application-architecture.md) §25 says what is built, and the [changelog](../CHANGELOG.md) how.

## Built recently

- **Before December:** Application and container (0.5); business events (0.6); work items (0.7); online help, the architecture review's corrections (0.8); one process on one port, nothing built to start (0.9).
- **Framework first** (runtime 0.9.1–0.13, mde `specs/architecture/framework-first.md`): what every application wrote for itself is the framework's, from the starter (`mde init --stack mde-runtime`) to composition and the capability with its entities.
- **The pages** (`@omnibuilder/pages` 0.2–0.17): profile pages by convention and dashboards, the page catalog, the page designer (layouts saved in `ui.json`), the Filter panel (quick search, chips, More), panel types an application adds (`Extensions`), the Chart panel, the Help add-on; context values, lists read a page at a time, operation forms, authorization from the application, controls, List hooks, page templates and pages of the application's own (0.15–0.17).
- **`/meta`** (runtime 0.14–0.17): the application describes itself, each part with its runtime schema; **the API as OpenAPI 3.1** (`/meta/api`); the workflow part.
- **The App Runner** (`mdex-app`, 0.18) and **the super-user** (`AUTH_SUPER_USER_ROLE`, 0.19).

CI runs every package's tests on each push to `main`.

## Now

| Item | Why | Design |
|---|---|---|
| **Persistence per stack: JSON or PostgreSQL, each whole** (**built**, runtime 0.22.0, tools 0.4.80) | Decided 2026-12-10: the stack chooses the persistence. Two stacks, `mde-runtime` (JSON files) and `mde-runtime-postgres` (relational throughout); `mde prepare` sets `MDE_PERSISTENCE` from the stack. On PostgreSQL the users become relational tables (`mde_users`, their roles and links; `@omnibuilder/auth`'s `PgUserStore` too), and the history and the business events rows with their whole record or message in `jsonb`; `mde_documents` and `Store`'s document methods go. MDX loads `seed.json` into empty tables. The whole package tested on each stack: the skeleton with its migrations, `mde prepare`'s smoke step on a scratch database, the store, users, history and outbox suites on both. No migration of existing data (hr-prototypex is reset). | mde `specs/architecture/mdx-persistence-stacks.md` |
| **`ctx.service(name)` for Entity Classes** | An Entity Class reaches an application's adapter (a mail service, another system's API) through its context, resolved from MDX's container (`Container.install`, `MDE_ADAPTERS`). Closes the adapter-isolation gap, and keeps Entity Classes free of any framework, so a later Nest host (deferred, 2026-12-10) needs no change to them. Goes with the Method's rule (below). | mde `specs/architecture/mdx-backend-coverage.md` |
| **The optional Features registry made true** | `FeatureRegistry` realizes 15 of the Method's 40 optional Features; about 6 more are built but unregistered, so `/meta`'s `realization` reports them as not realized: `comments`, `work-items`, `assignment` (`src/work/`), `outbox`, `inbox` (`src/events/`), `search`, `online-help`. Register them; bring §8 of the runtime overview and the `mde-runtime` stack's `features:` in line. | mde `specs/architecture/mdx-backend-coverage.md` |
| **A design attribute with no column, caught** | The agent writes the migrations (decided 2026-12-10); an attribute the design gains with no column is only warned about in the log (`not stored, no column`). A check in `mde verify` (or `mde prepare`) that every design attribute has its column, so a migration left behind is found. | to write |
| **The correlation id, end to end** (**server and starter built**, runtime 0.22.0; `@omnibuilder/pages` asked) | Asked for 2026-12-10: one id from the client to the database and back. Today the server makes its own for each request (`withCorrelationId`, `randomUUID`), tags its log lines and business events with it, but ignores one the client sends, doesn't return it, and the pages don't send one. To build: the client (`@omnibuilder/pages`' data access, `api.ts`) makes the id for each user action and sends it (`X-Correlation-Id`, or W3C `traceparent`); the server uses it when given, else makes one, returns it in a response header and in every refusal's body; it reaches every log line, the engine's operations, the store's writes, the history, the business events, webhooks and work items. The Workbench's calls to the app send theirs too. | to write |
| **Monitoring: transactions through the tiers, seen from the Workbench** | Asked for 2026-12-10. How many transactions go through each tier (the page, the API, the engine, the store, the events and their deliveries), how long each takes, and which fail, live, in the Workbench, and each one followable by its correlation id across the tiers. Proposed: build on **OpenTelemetry**, the standard: the runtime emits a trace per request with a span per tier, and metrics (counts, durations, errors per entity and operation); the correlation id is the trace's id. The Workbench gets a Monitor view (throughput and latency per tier, recent transactions, one transaction's path), fed by the runtime (`/meta/monitor`, or an in-process collector), so nothing else is installed; and the same data can be sent to any OpenTelemetry tool (Jaeger, Grafana, a cloud's) by setting an exporter in `.env`. Replaces the old Observability item (structured logs with one id; metrics; health with detail). Logging itself is built (`MDE_LOG_LEVEL`, `app/logs/runtime.log`). | mde `specs/architecture/mdx-monitoring.md` (proposed) |
| **Related records in one read** (`?include=`) | A page that shows an employee, their skills and their assignments makes three requests today, and HR-Prototypex loads every entity at start to join them in the browser. `GET /api/Employee/e1?include=skills,assignments.project`: what may be included is the design's relationships (both ways); each included record within the caller's read restriction; two levels at most, one query per relationship. | to write |
| **Multi-record transactions from a client** | Today several changes are one transaction only on the server (a custom operation's `ctx.tx.run`, `app.transaction`). A client (a page saving an order and its lines) has no way to ask for several changes, all or none. Two forms: **designed use cases that run** (their steps naming the operations they invoke, so `POST /use-cases/<id>/run` carries out the design's own use case), and a **batch** (`POST /api/transaction`, a list of operations, a later one referring to a record an earlier one made), each authorized as the caller, all in one transaction. | below; to write |
| **The pages' views and work queues** | A named set of filters, sort, columns and layout; queues made in advance; shared and watched views (step 3 of the extensions design; steps 1, 2 and 4 are built, pages 0.15–0.17). | mde `specs/design/framework/pages-extensions.md` |
| **Inbox, outbox refinements and policies, from OWF** | Messages from other systems taken durably, then applied once; notification and security policies declared in the design. Proposed, for review. | mde `specs/design/framework/inbox-outbox-policies.md` |
| **List search and pagination on the server** | The pages search and filter in the browser, over the data the page read (the Filter panel); a list still returns every record. Server-side search by field, sort and pages, with the source saying which filters it applies itself. | [list-search.md](list-search.md) |
| **Idempotency keys on writes** | A client that retries a create or a batch after a timeout can make the change twice; only webhooks (`X-MDE-Event-Id`) and the process port carry idempotency today. An `Idempotency-Key` header: a retry gets the first result back instead of running again. Goes with the batch. | to write |
| **Optimistic concurrency over HTTP** | The store enforces a record's version (`PostgresStore`), but the API does not expose it: `ETag` on a read, `If-Match` on a change, `412` when the record changed meanwhile, so one person's edit never silently overwrites another's. | to write |

## Next

| Item | Why |
|---|---|
| **Notifications** | A person told when something happens: a consumer of business events ([business-events.md](business-events.md)). |
| **Publishing the packages to npm** | The tools and applications use `mdex` by path; a deployment must clone it beside them. Built packages are already made by `npm pack`. `@omnibuilder/pages` too (OWF would use it from npm). |
| **The architecture review's open items** ([findings](architecture-review-findings.md)) | A06 store selection through registered adapters; A10 a typed Feature contract; A11 the engine's remaining responsibilities; the lifecycle guard owned by the engine instead of wrapped methods; conformance suites a replacement store or consumer must pass; two applications in one process, tested. |
| **Business events, completed** | A dedicated PostgreSQL outbox; external events (`POST /api/business-events`); replay. |
| **Reads that scale** | Links and comments are found by reading their whole table: indexed queries on the target's columns. |
| **The optional Features not realized** | Of the Method's 40, after the registry is made true, about 19 remain. Collaboration: `bookmarks`, `following`, `mentions`, `messaging`, `sharing`, `save-for-later`, `tags`, `annotations`; `notifications` (events exist; no policies yet, with the inbox/outbox item). Data: `attachments` (below, File attachments), `business-journal`, `status-history`, `ordering`, `polymorphic-reference`, `single-primary`, `hierarchy` (only inside work items). Behaviour: `pagination` (with list search), `asynchronous-operation`. Each when an application needs it; the order to be chosen. |
| **Contract versioning** | No versioning of the API or the business events: a change to a design reaches every client at once. A version on `/api` and on each event type, and what a breaking change is. |
| **Production hardening** | Rate limits, security headers, request-size limits, a maximum number of operations in a batch: none exist today, and all are needed before a public deployment. |
| **Deploying an application** | `render.yaml` deploys the Workbench, not an application: HR-Prototypex as one service on one port, with PostgreSQL. Goes with publishing the packages. A container image (the Method's `containerization`, when chosen) belongs here; deferred 2026-12-10 until an application is deployed. |
| **HR-Prototypex's open items** | F-006, and an admin guide beside the user guide. |

## Later, to consider

| Item | Why, and the condition |
|---|---|
| **NestJS as MDX's host** (deferred 2026-12-10) | Stay light: MDX stays on plain Node. If it comes, Nest hosts MDX as a module (`@omnibuilder/nest`, `MdxModule.forRoot`, as `AuthModule` does); Entity Classes run unchanged through `ctx.service`; only an application's own routes become controllers. The cost is a decorator build step and a second way of working. **When:** an application needs a message broker or a production deployment, or `nest-carbon` and MDX are to share one backend. mde `specs/architecture/mdx-backend-coverage.md`. |
| **GraphQL, as an optional adapter beside REST** | The client chooses the shape of each read, in one request, from a typed schema it can discover; live updates as subscriptions fed by business events. Generated from the design and calling the same engine, so authorization and rules cannot differ from REST's. The cost is on the server: authorization at every nested field, query depth and cost limits, batching against N+1, refusals mapped into GraphQL's errors; and for the full stack, resolvers the AI writes and Features the Method checks. REST stays the platform's API (the Workbench, tests, auth, webhooks). **It does not solve multi-record transactions:** the specification runs a request's mutations in order, but not as one transaction (a failure leaves the earlier ones done, with partial `data` beside `errors`), and a later mutation cannot use a record an earlier one made. GraphQL servers make several changes atomic by one mutation per business operation, run by the server in one transaction, or by wrapping the whole request in one (Hasura and PostGraphile, with nested inserts as an extension). Both are the runtime's own [multi-record transactions](#multi-record-transactions-what-exists-and-the-proposal) under another name, so those come first, on REST, and GraphQL's mutations would map onto them, not replace them. **When:** an application's pages need reads `include` does not serve well (rich dashboards, mobile, outside developers), or live subscriptions. Order then: queries, mutations mapped to the design's operations, subscriptions. Effort: about 2–3 weeks on the runtime, as much again for the NestJS stack and the Method. |
| **File attachments** | Files on records: uploads, and their storage behind a port. |
| **Import and export** | Records in and out (CSV), through the same authorized operations. |
| **Multi-tenancy** | When an application serves more than one organization. |
| **Process mode** (built, on hold since 2026-10-27) | Since Method 0.7.2, workflow is OWF's (bpmnServer4): it runs the capability design's processes, and the runtime describes them at `/meta/workflow` without running them. What follows is the runtime's own process mode, kept for reference. BPMN processes on work items, through an adapter behind the runtime's `ProcessEngine` port ([Process_Management_Architecture.md](Process_Management_Architecture.md)). Built and kept off the main line: the runtime's process mode (`MDE_PROCESSES=bpmn`, `/processes`, processes deployed from the design), `@omnibuilder/process-bpmn`, and the embeddable BPMN Server on the `bpmn-integration` branch here (runtime 0.13.0); the Method's Executable workflow Feature (the AI writes the BPMN from the workflow; six checks) on mde's `bpmn-process-mode` branch, parked as `work/future/executable-workflow.md`; the engine's own changes on bpmn-server's `feature/embeddable-engine` (3.1.0, not published). **To resume:** publish bpmn-server, merge `bpmn-integration` with the runtime taking the engine from npm instead of `vendor/`, and bring the Feature back into the Method. |
| **The agent runner** | Work items assigned to an AI agent, which works as its own principal ([case-work.md](case-work.md)). |
| **Rust or another runtime language** | Not planned: the runtime runs applications' TypeScript (Entity Classes, hooks), so a port would need an embedded JavaScript engine or a different extension model. Revisit only for a measured need (speed, footprint) that a single-file Node build cannot meet. |

## What needs the Method first

Some items change the design or its Features before the runtime can build them:

| Item | Method change |
|---|---|
| Designed use cases that run | a use case's step may carry `invoke` (the design schema) |
| List search | the list-search Feature, and what a design says is searchable |
| The batch | its Feature: the endpoint, its limit, its refusals |
| `ctx.service` | the `mdex` Target's Entity Class rule: an Entity Class imports only `@omnibuilder/runtime` and reaches anything external through `ctx.service`, never by constructor injection |
| Persistence per stack | the `mde-runtime-postgres` stack; the `mdex-runtime` architecture offering both; `mde prepare` taking the persistence from the stack |

## Multi-record transactions: what exists, and the proposal

**What a client can do today:**

| Way | One transaction of | Request |
|---|---|---|
| A change: create, update, delete, a transition | one record, and whatever its hooks and rules do | `POST /api/<Entity>`, `PATCH /api/<Entity>/<id>`, `DELETE …`, `POST /api/<Entity>/<transition>` |
| A custom operation | its record, and every change its Entity Class method makes through `ctx.tx.run` (each authorized as the caller) | `POST /api/<Entity>/<operation>` `{ id, … }` |
| A use case's steps | each step's operation, in order | `POST /use-cases/<name>/run` `{ <inputs> }`: only for a use case whose steps name the operations they invoke, which the requirements-era use cases do; **a designed use case's steps are prose, so it does not run** |
| The application's own code | anything it does in it | `app.transaction(principal, fn)`, on the server only |

**Proposed:**

1. **Designed use cases that run.** A designed use case's step may name the operation it invokes and where its arguments come from (the use case's inputs, or an earlier step's result): `{ "text": "…", "invoke": { "operation": "Order.create", "arguments": { "customer": "$customer" }, "as": "order" } }`. `POST /use-cases/<id>/run { inputs }` carries out the steps in one transaction, each authorized as the caller; a failing step undoes the ones before it. The Authorization is already derived from the use case's operations.
2. **A batch, for a client that composes its own:**

```http
POST /api/transaction
{ "operations": [
    { "op": "create", "entity": "Order", "data": { "customer": "c1" }, "as": "order" },
    { "op": "create", "entity": "OrderLine", "data": { "order": "$order.id", "product": "p7", "quantity": 2 } },
    { "op": "run", "entity": "Order", "operation": "submit", "id": "$order.id" }
] }
→ 200 { "results": [ {…the order}, {…the line}, {…the submitted order} ] }
→ 4xx { "error": …, "at": 1, "code": …, "rule": … }   nothing stored
```

Each operation is authorized and checked exactly as on its own; `"$order.id"` names a value from an earlier operation's result; the whole is one transaction, with one commit, one set of business events, and one refusal (which operation, and why) when any fails. Bounded (a maximum number of operations).
