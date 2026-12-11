---
type: roadmap
title: MDEX roadmap
status: current (2026-12-11)
---

# MDEX roadmap

What is next for the MDE runtime and its packages, in the order proposed. Each item links its design when there is one; the [runtime overview](runtime-application-architecture.md) §25 says what is built, and the [changelog](../CHANGELOG.md) how.

## Built recently

- **Before December:** Application and container (0.5); business events (0.6); work items (0.7); online help, the architecture review's corrections (0.8); one process on one port, nothing built to start (0.9).
- **Framework first** (runtime 0.9.1–0.13, mde `specs/architecture/framework-first.md`): what every application wrote for itself is the framework's, from the starter (`mde init --stack mde-runtime`) to composition and the capability with its entities.
- **The pages** (`@omnibuilder/pages` 0.2–0.17): profile pages by convention and dashboards, the page catalog, the page designer (layouts saved in `ui.json`), the Filter panel (quick search, chips, More), panel types an application adds (`Extensions`), the Chart panel, the Help add-on; context values, lists read a page at a time, operation forms, authorization from the application, controls, List hooks, page templates and pages of the application's own (0.15–0.17).
- **`/meta`** (runtime 0.14–0.17): the application describes itself, each part with its runtime schema; **the API as OpenAPI 3.1** (`/meta/api`); the workflow part.
- **The App Runner** (`mdex-app`, 0.18) and **the super-user** (`AUTH_SUPER_USER_ROLE`, 0.19).

- **December 10–11:** packages renamed to `@omnibuilder`; page designs split into individual files; page/record/element annotations, discussion threads, screenshots, internal messages, sharing and feedback sent to agents (pages 0.25–0.28.4, runtime 0.24–0.27.2). Package publication is reported in the latest changelog; verify registry availability separately.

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
| **The pages' views and work queues** | A named set of filters, sort, grouping, columns and layout; queues made in advance; personal, shared and watched views (step 3 of the extensions design; steps 1, 2 and 4 are built, pages 0.15–0.17). Reuse the common query contract for views, queues and reports. | mde `specs/design/framework/pages-extensions.md` |
| **Inbox, outbox refinements and policies, from OWF** | Messages from other systems taken durably, then applied once; notification and security policies declared in the design. Proposed, for review. | mde `specs/design/framework/inbox-outbox-policies.md` |
| **Common query engine (high priority): list search, pagination, reporting** | One model-driven query contract below REST and GraphQL: typed field predicates, boolean combinations, text/reference search, projections, stable sorting, pagination, related-record traversal, grouping and aggregation. Execute on JSON and PostgreSQL (parameterized SQL, pushdown where possible); enforce row and field permissions before filtering, counting and aggregation. The pages' Filter panel already handles browser-side filtering, but the current runtime source still fetches whole lists. Extend it to push supported queries down. | [list-search.md](list-search.md); common query design to write |
| **GraphQL, as an optional adapter beside REST** | The client chooses the shape of each read, in one request, from a typed schema it can discover; live updates as subscriptions fed by business events. Generated from the design and calling the same engine, so authorization and rules cannot differ from REST's. The cost is on the server: authorization at every nested field, query depth and cost limits, batching against N+1, refusals mapped into GraphQL's errors; and for the full stack, resolvers the AI writes and Features the Method checks. REST stays the platform's API (the Workbench, tests, auth, webhooks). **It does not solve multi-record transactions:** the specification runs a request's mutations in order, but not as one transaction (a failure leaves the earlier ones done, with partial `data` beside `errors`), and a later mutation cannot use a record an earlier one made. GraphQL servers make several changes atomic by one mutation per business operation, run by the server in one transaction, or by wrapping the whole request in one (Hasura and PostGraphile, with nested inserts as an extension). Both are the runtime's own [multi-record transactions](#multi-record-transactions-what-exists-and-the-proposal) under another name, so those come first, on REST, and GraphQL's mutations would map onto them, not replace them. **Priority raised 2026-12-11:** design the read adapter alongside the common query engine, rather than waiting for a particular application. Deliver generated typed queries and nested reads first; mutations follow the atomic REST operations/batch, and subscriptions follow event delivery. The earlier estimate (2–3 weeks on the runtime, as much again for the NestJS stack and Method) is preliminary; NestJS remains deferred. |
| **Idempotency keys on writes** | A client that retries a create or a batch after a timeout can make the change twice; only webhooks (`X-MDE-Event-Id`) and the process port carry idempotency today. An `Idempotency-Key` header: a retry gets the first result back instead of running again. Goes with the batch. | to write |
| **Optimistic concurrency over HTTP** | The store enforces a record's version (`PostgresStore`), but the API does not expose it: `ETag` on a read, `If-Match` on a change, `412` when the record changed meanwhile, so one person's edit never silently overwrites another's. | to write |

## Next

| Item | Why |
|---|---|
| **Notifications** | A person told when something happens: a consumer of business events ([business-events.md](business-events.md)). |
| **Package publication and adoption** | The December 11 changelog reports public publication under `@omnibuilder`; verify registry packages, adopt versioned dependencies where appropriate and retain the local development path. OWF can consume the pages package when its integration is ready. |
| **The architecture review's open items** ([findings](architecture-review-findings.md)) | A06 store selection through registered adapters; A10 a typed Feature contract; A11 the engine's remaining responsibilities; the lifecycle guard owned by the engine instead of wrapped methods; conformance suites a replacement store or consumer must pass; two applications in one process, tested. |
| **Business events, completed** | A dedicated PostgreSQL outbox; external events (`POST /api/business-events`); replay. |
| **Reads that scale** | Links and comments are found by reading their whole table: indexed queries on the target's columns. |
| **The optional Features not realized** | Of the Method's 40, after the registry is made true, about 19 remain. Collaboration: `bookmarks`, `following`, `mentions`, `save-for-later`, `tags`; reconcile and register the recently built `messaging`, `sharing`, and `annotations`; `notifications` (events exist; no policies yet, with the inbox/outbox item). Data: `attachments` (below, File attachments), `business-journal`, `status-history`, `ordering`, `polymorphic-reference`, `single-primary`, `hierarchy` (only inside work items). Behaviour: `pagination` (with list search), `asynchronous-operation`. Each when an application needs it; the order to be chosen. |
| **Contract versioning** | No versioning of the API or the business events: a change to a design reaches every client at once. A version on `/api` and on each event type, and what a breaking change is. |
| **Production hardening** | Rate limits, security headers, request-size limits, a maximum number of operations in a batch: none exist today, and all are needed before a public deployment. |
| **Deploying an application** | `render.yaml` deploys the Workbench, not an application: HR-Prototypex as one service on one port, with PostgreSQL. Goes with publishing the packages. A container image (the Method's `containerization`, when chosen) belongs here; deferred 2026-12-10 until an application is deployed. |
| **HR-Prototypex's open items** | F-006, and an admin guide beside the user guide. |

## Later, to consider

| Item | Why, and the condition |
|---|---|
| **NestJS as MDX's host** (deferred 2026-12-10) | Stay light: MDX stays on plain Node. If it comes, Nest hosts MDX as a module (`@omnibuilder/nest`, `MdxModule.forRoot`, as `AuthModule` does); Entity Classes run unchanged through `ctx.service`; only an application's own routes become controllers. The cost is a decorator build step and a second way of working. **When:** an application needs a message broker or a production deployment, or `nest-carbon` and MDX are to share one backend. mde `specs/architecture/mdx-backend-coverage.md`. |
| **Multi-tenancy** | When an application serves more than one organization. |
| **Data Workbench and open-source tool integration** (deferred 2026-12-11) | ERD-driven, page-independent exploration, queries and governed data manipulation over logical models, SQL and APIs; evaluate existing open-source components before building. Resume after the common query engine and GraphQL read foundation are established and a concrete use case warrants it. See [Data Workbench](#data-workbench--deferred-initiative-2026-12-11). |
| **Process mode** (built, on hold since 2026-10-27) | Since Method 0.7.2, workflow is OWF's (bpmnServer4): it runs the capability design's processes, and the runtime describes them at `/meta/workflow` without running them. What follows is the runtime's own process mode, kept for reference. BPMN processes on work items, through an adapter behind the runtime's `ProcessEngine` port ([Process_Management_Architecture.md](Process_Management_Architecture.md)). Built and kept off the main line: the runtime's process mode (`MDE_PROCESSES=bpmn`, `/processes`, processes deployed from the design), `@omnibuilder/process-bpmn`, and the embeddable BPMN Server on the `bpmn-integration` branch here (runtime 0.13.0); the Method's Executable workflow Feature (the AI writes the BPMN from the workflow; six checks) on mde's `bpmn-process-mode` branch, parked as `work/future/executable-workflow.md`; the engine's own changes on bpmn-server's `feature/embeddable-engine` (3.1.0, not published). **To resume:** publish bpmn-server, merge `bpmn-integration` with the runtime taking the engine from npm instead of `vendor/`, and bring the Feature back into the Method. |
| **The agent runner** | Work items assigned to an AI agent, which works as its own principal ([case-work.md](case-work.md)). |
| **Rust or another runtime language** | Not planned: the runtime runs applications' TypeScript (Entity Classes, hooks), so a port would need an embedded JavaScript engine or a different extension model. Revisit only for a measured need (speed, footprint) that a single-file Node build cannot meet. |

## Data Workbench — deferred initiative (2026-12-11)

**Status: back burner; research and integration candidates only.** Do not add this to the current implementation sprint or displace the Frappe benchmark priorities. Potentially a standalone MDE tool, as well as a Workbench capability, for existing applications and MDEX applications. It is distinct from the Page Designer: users explore data directly from the model and its relationships without authoring application pages.

### Scope

- Three entry points: logical entity model (business semantics mapped to actual sources), physical SQL model (tables, keys and constraints), API model (REST/OpenAPI or GraphQL schema and declared relationships). Use source adapters and explicit mappings; a logical model alone contains no live records.
- Interactive ERD as the navigation surface: browse an entity's records, follow relationships in either direction, display connected datasets and instance-level relationship graphs; distinguish model/schema edges from actual record links.
- Visual joins, selection/projection, filtering, sorting, grouping, aggregation, query preview and saved reusable queries; promote a saved query to a report, dashboard or panel when useful.
- Governed editing and business operations; drag-and-drop source/target attribute mapping, transformations, preview/dry-run, validated import/export and referentially consistent data subsets for testing and migration. Cross-source joins and transfers need explicit identity, mapping, limits and failure semantics.
- Reuse the shared query engine, metadata, authorization and existing page controls where appropriate, without making application page definitions a prerequisite. MDEX writes must go through authorized runtime operations and transactions; direct SQL defaults to read-only. External-source writes require separately authorized adapters, validation and audit. Enforce permission checks on relationships, counts, exports and graph expansion.

### Open-source integration candidates

| Project | Role to evaluate | Integration approach |
|---|---|---|
| [LibreDB Studio](https://github.com/libredb/libredb-studio) | Browser-based database explorer, ERD, data grid and query UX | First candidate for React/TypeScript component reuse; assess separation from its database access layer. |
| [React Flow](https://reactflow.dev/) / [ELK.js](https://github.com/kieler/elkjs) | Interactive canvas and automatic diagram layout | Shared graphical foundation for model, query, relationship and mapping views; check ELK license obligations. |
| [Jailer](https://github.com/Wisser/Jailer) | Relational navigation, connected datasets and referentially consistent subsetting | Study its browsing and extraction model; evaluate a separate service/adapter or reimplementation of the interaction pattern rather than porting its Java UI. |
| [Nybble](https://github.com/datajoins/nybble) | Multi-source exploration, virtual relationships and cross-source queries | Evaluate architecture, adapter contracts, maturity and reuse feasibility. |
| [AWS Graph Explorer](https://github.com/aws/graph-explorer) | Interactive instance-level graph exploration | Evaluate reusable React graph components and decouple graph database assumptions through a relationship provider. |
| [SQL Cartographer](https://github.com/ikelaiah/sql-cartographer) | ERD-based visual query construction | Evaluate query-builder interaction and translation to the common query model. |
| [DBeaver Community](https://github.com/dbeaver/dbeaver) | Database browsing, editing and data transfer | Reference community-edition UX and adapter patterns; assess standalone integration where useful. |

Only open-source implementations are candidates; prefer permissively licensed reusable components. Confirm actual license, edition boundary, dependency licenses, maintenance status and source/API compatibility at evaluation time. These are shortlisted candidates, not selected dependencies. No proprietary editions or commercial-only features are required.

### Resume conditions and evaluation order

1. Common model-driven query contract and GraphQL read adapter available; source permissions and relationship metadata established.
2. Choose a concrete HR/project or external-database use case. Evaluate LibreDB Studio and React Flow/ELK.js first; then Jailer, Nybble and AWS Graph Explorer. Compare adopt/wrap/adapt/reference options; do not fork entire applications by default.
3. Prototype ERD-to-live-data navigation with SQL and the MDEX API, including a related-record join, a record graph and saved query; then test mapping, dry-run import and authorized export of a consistent subset.
4. Verify permission isolation, query limits, stable results, audit and failure handling, licensing and component-level tests before promoting the initiative into active development.

## Application framework capability roadmap — Frappe benchmark (2026-12-11)

**Direction:** use [Frappe Framework](https://docs.frappe.io/framework/user/en/basics) and its [Framework UI source](https://github.com/frappe/frappe/tree/develop/ui) as functional benchmarks and selective sources of reusable components, not as a replacement for MDEX. Keep the React page framework, entity runtime, Method and OWF separation. Review upstream licenses and dependencies before adopting code; prefer existing independent libraries or adapters to a Vue rewrite or a Frappe backend dependency.

Baseline: the December 11 MDEX source already has generic lists/details, child record editing, reference controls, configurable columns, filters, trees, measures, charts, a layout designer, extensible panels/controls/forms/templates, lifecycle hooks, authorization, history, business events and collaboration. Kanban and Gantt are implemented as application extensions in `apps/pages-demo`, not yet framework panels. Do not rebuild these capabilities merely for Frappe parity. Frappe's mature Desk and emerging Framework UI are distinct; a feature in Desk need not be available as an independent Framework UI component.

The priorities below are proposed sequencing within the existing roadmap, not a commitment to dates or a claim that any new capability is implemented. Keep existing security, transaction and operational hardening work in parallel.

| Priority | Capability | Scope / reuse direction |
|---|---|---|
| 1 | **Shared query engine and GraphQL API** | The common query contract in Now, available through REST/OpenAPI and a generated GraphQL read adapter. Support projections, authorized relationship queries, stable paging, filtering, sorting, grouping, aggregates and reusable query definitions. Extend the existing Filter and List panels, rather than replacing them; investigate Frappe ConditionBuilder as a reference for nested predicates. |
| 2 | **Generic reporting and dashboards** | Metadata-driven report designer and report panel, saved queries, selected and calculated columns, groups/subtotals, charts, aggregate measures and CSV/spreadsheet export. Reuse the query engine, existing panels and chart controls. Investigate Frappe Report Builder and Query Report patterns; do not execute arbitrary user SQL. |
| 3 | **Named views and work queues** | Extend existing personal layout/column customization to named personal and shared filters, sort, group, columns and layout; bookmarks and watched queues; bulk record actions with per-record permission checks, preview and explicit transaction semantics. |
| 4 | **Data import/export** | Generic CSV and spreadsheet mapping, dry-run validation, reference resolution, duplicate handling (create/update explicitly), error report, authorized batch processing and restart/retry semantics. Export the same authorized query results, including report data. Evaluate Frappe DataImport UX and independently reusable parsers. |
| 5 | **Information and collaboration management** | General file attachments with storage port, permissions, metadata and retention; generic record activity timeline integrating change history, lifecycle events, comments, messages and OWF work. Extend the existing Share component with mentions, following, tags, bookmarks and subscriptions. Document revisions, stable identity, provenance and baselines as a separate information lifecycle capability (beyond simple attachments). |
| 6 | **Print and document publication** | Metadata-driven templates for record and report printing, preview, HTML/PDF generation, template versions and reproducible outputs. Study Frappe Print Format Builder; evaluate a standalone renderer before porting. Semantic document extraction/transformation with explicit source ownership and revision provenance is a subsequent design study, not a prerequisite for printing. |
| 7 | **Communication and notification services** | Email accounts and inbound/outbound email associated with records, notification preferences, event/policy-driven delivery, durable retry and deduplication, subscription management. Integrate the OWF inbox/outbox and policy direction; reuse the existing internal messaging service. |
| 8 | **Reusable Kanban and Gantt** | Promote the existing demo extensions into independently tested reusable panels; metadata-driven lane/status mapping, schedule fields, authorized drag/drop operations and consistent filtering. Evaluate Frappe Gantt only if it adds meaningful functionality; retain the existing panel registry. |
| 9 | **Calendar and advanced controls** | Generic calendar panel with date/range mapping and authorized actions; improve reference lookup, multi-select, editable grid and condition-builder controls. Evaluate Frappe components or React-compatible alternatives selectively. |
| 10 | **Application administration and production readiness** | Field-level authorization, user/role administration, schema/migration validation (preserve agent-written migrations), backup/restore, deployment upgrades, configuration, operational monitoring, security hardening and internationalization. Review multi-tenancy only when needed. |

### Query/API architecture and delivery

- **One query model and execution path:** model/authorization metadata → validated query → entity query service → JSON or PostgreSQL adapter. REST and GraphQL call this same service, as do reports, dashboards, work queues and exports. No API bypasses the engine or grants broader access.
- **REST/OpenAPI stays the platform contract.** Generate a typed GraphQL schema from the existing design metadata for flexible related reads, including selective fields and nested relations. Keep custom business operations and transactional writes governed by the engine; GraphQL mutations map onto those operations rather than introducing an independent write path.
- **Delivery order:** common typed query and conformance tests; pushdown for lists; generated GraphQL reads and relation batching; grouping/aggregates and report panels; atomic batch/use-case operations before GraphQL mutations; subscriptions through business events later.
- **Safety and scale:** authorize every selected/traversed/filterable field and relation, including aggregates and counts; cap depth, query cost, page size and export size; parameterize SQL; batch nested reads to avoid N+1; use stable ordering and equivalent semantics on both stores.
- **Verification:** use the same HR/project dataset on JSON and PostgreSQL; test matching REST/GraphQL results, denied nested access, aggregate leakage, paging stability, report/export parity, and query count/latency for multi-panel reads. Add Method feature promises and automated checks rather than application-specific generated implementations.

### Reuse evaluation

Use small, isolated prototypes for advanced condition building, activity timelines, import mapping, file upload, report/print design and calendar. For each, record the upstream repository/version/license, backend and UI dependencies, adopt/wrap/adapt/port decision, integration contract and conformance tests. Existing MDEX List, Detail, layout, and extension infrastructure remain the default.

## What needs the Method first

Some items change the design or its Features before the runtime can build them:

| Item | Method change |
|---|---|
| Designed use cases that run | a use case's step may carry `invoke` (the design schema) |
| List search / common query engine / GraphQL | searchable, filterable, sortable, traversable, groupable and aggregatable fields; authorization and query cost constraints; generated schema and REST/GraphQL conformance promises |
| Reports and named views | reusable query definitions, report columns/measures, personal/shared view ownership and permissions |
| Import/export and information management | import mappings and validation promises; attachment and revision metadata, ownership and retention; authorized export |
| Reusable panels and communications | panel contracts for Kanban, Gantt and calendar; notification and delivery policies; collaboration feature registry reconciliation |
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
