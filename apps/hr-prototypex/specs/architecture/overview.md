---
type: architecture
title: Application architecture
stack: mde-runtime
targets: [business-requirements, ui-design, prototype]
---

# Application architecture

## Decision or principle

Run the application on the MDE runtime, with React and IBM Carbon pages built by Vite. The application has no backend of its own: the runtime runs it from its design (the capability designs, with the meaning compiled from the requirements), holds the records, enforces the business rules and the generated Authorization, and serves the pages' data. This resolves the mde-runtime stack for the [HR-Prototype scope](../requirements/domain.md); it replaces the earlier nest-carbon choice, to keep the prototype to its model and its pages.

## Layers and boundaries

React pages call the runtime's API (`/api/<entity>`, `/model`) through one data-access module (`app/frontend/src/data.ts`), which alone knows where the runtime is (`config.json`, from `.env`) and maps its names to the pages'. The pages never write storage. Employee records, performance management and project assignments are capabilities sharing Employee references, not copies. No external business integrations are required.

## Persistence and transactions

The runtime keeps the records in the store `.env` names (`MDE_PERSISTENCE`): `app/data/data.json` (the default), or the application's PostgreSQL database, in the tables and columns its design names, created by the application's SQL migrations and loaded from its fictional seed. Each change is one transaction: the runtime checks it (required values, references, the design's rules, authorization) on a copy, and writes only when it holds. Employee updates carry the version they read (optimistic concurrency): a write from a stale version is refused.

The design states the rules the runtime evaluates: uniqueness and the date intervals as conditions, and the assignment commitment (no employee above 100% on any day, within employment and project dates) as an Entity Class function (`app/backend/ProjectAssignment.ts`, registered by `app/backend/app.ts`), which ProjectAssignment.create and Employee.update both enforce.

## Local runtime and configuration

Run a local demonstration with fictional data. `mde:start` builds the pages if needed, starts their web server (`WEB_PORT`) and the application's runtime (`mde runtime`, `MDE_RUNTIME_PORT`, default 3092), and, on PostgreSQL, creates a missing database, migrates, and inserts the stable fictional seed without overwriting edited records. Destructive reset is a separate explicit command. Commands live in App: `mde:install`, `mde:build`, `mde:test`, `mde:start`, `mde:health`, `mde:stop`. Health checks the pages' server and the runtime.

Configure the bind host, ports, base path, the store, and the log level (`MDE_LOG_LEVEL`) in `.env`. Default bind is loopback. The runtime logs each request, operation and refusal to `app/logs/runtime.log`.

## UI and authorization

Use Carbon navigation, tables, form controls, notifications and accessible dialogs consistently. Each aggregate gets a list and profile; Project's profile owns assignment rows. Use-case flows are guided forms with confirmation and success outcomes. One shared Home route renders the current role's CSF dashboard and launchers; the role Specs define the measures. The compact [page set](../design/page-set.md) and [navigation map](../design/diagrams/navigation.md) define the screens.

The demo has a visibly labeled role selector; the pages send the chosen role to the runtime, which applies the [generated authorization](../design/authorization.json) on every request, and UI visibility follows the same grants. All records are fictional. This demo selection is not identity authentication and must remain loopback-only.

Reference selectors show business labels, not ids. Hide actions and related panels the current role cannot access. Loading, empty lists, field errors, refused operations (with the rule the runtime names), missing records, access denial and unexpected errors all have visible outcomes; preserve form input after a refusal.

## Rationale and consequences

The runtime keeps the prototype to its model: what the requirements and the design say is what runs, with no backend code to keep in step. The trade-offs: the runtime is a prototype's server, run locally; the business rules no condition can say live in Entity Classes; and production concerns (identity, deployment) are outside this build.

## Targets in scope

The mde-runtime stack's Targets: business-requirements, ui-design and prototype, as the Goal adopted on 2026-10-15.

## Diagrams

- [Architecture](diagrams/architecture.md)
- [Request interaction](diagrams/interactions.md)

## Local assignment approval command handler

AssignmentRequest is one domain entity holding decisions, current status and append-only JSON history. The local pages server dispatches `/assignment-requests` commands to app/backend/assignment-requests.mjs, using the existing PostgreSQL store. This bounded application handler supplies the multi-person process that the installed runtime does not execute. It validates the demo role/person and serializes updates with row locks and a version check. Final approval locks the referenced tables, rechecks the shared assignment commitment rule, and writes the confirmed assignment, request status and history in one transaction. Generic runtime writes to requests and direct assignment creation are refused so they cannot bypass this process. Existing records remain readable through the runtime.

The coordinator nominates the employee manager for this demo; no organization hierarchy is inferred. Pending requests reserve no capacity. Terms are immutable after submission; cancellation and resubmission handle changed terms. No BPMN engine or separate Approval entity is introduced. This local workflow requires PostgreSQL; JSON-only deployments show an explicit unavailable response. The role/person selector is demonstration identity, not authentication.
