# HR-Prototype

A local, fictional HR prototype on the MDE runtime, with React and Carbon pages. The application has no backend of its own: the MDE runtime (`mde runtime`) runs it from its design, holds the records, enforces the business rules (the assignment commitment through its Entity Class, `backend/ProjectAssignment.ts`, registered by `backend/app.ts`), and serves the pages' data.

From the project root, run `npm run mde:install`, then `npm run mde:start`. Startup builds the pages if needed, starts their web server on `WEB_PORT`, and starts the application's runtime on `MDE_RUNTIME_PORT` (default 3092). Choose one of three demo roles on the welcome screen. This is a fictional-data demonstration, not production authentication.

## Where the records are

`MDE_PERSISTENCE` in the root `.env` chooses:

- `json` (the default): `app/data/data.json`, loaded from `app/data/seed.json` on the first start.
- `postgres`: the application's PostgreSQL database, in the tables its design names. Startup then creates the database if absent, applies the versioned SQL migrations (`migrations/`), and loads the fictional seed without replacing existing records.

The two are separate stores; switching does not move data between them.

## Operations

- `npm run mde:install`: install the exact locked dependencies and Chromium for browser checks.
- `npm run mde:build`: typecheck the shared model and build the pages.
- `npm run mde:start`: restart the pages' server and the runtime (and, on PostgreSQL, migrate and seed).
- `npm run mde:health`: check the pages' server and the runtime.
- `npm run mde:stop`: stop both; the records are kept.
- `npm run mde:test`: run the unit, provisioning and browser scenarios.
- `npm run mde:test:ui`: run the browser scenarios against the running application.
- `npm --prefix app run db:create`, `migrate`, `seed`, `db:reset`: database operations, for `MDE_PERSISTENCE=postgres`. `db:reset` is destructive and requires `HRPROTO_RESET_CONFIRM` equal to `DB_NAME`, the application stopped, and project-owned Docker mode.

All records in `data/seed.json` are fictional. The seed uses stable UUIDs and inserts missing records only.

## Logs

- `app/logs/runtime.log`: every runtime request, operation, and refusal, as much as `MDE_LOG_LEVEL` says (`error`, `warn`, `info`, `debug`).
- `app/logs/runtime-server.log`: the runtime's own output (startup, errors).
- `app/logs/web.log`: the pages' server.
- `app/logs/run.json`: the processes `mde:start` owns.

Verification logs live in `evidence/tests/logs`.

## Configuration

The root `.env.example` lists all settings: `HOST`, `WEB_PORT` and `BASE_PATH` for the pages (`BASE_PATH` ends in `/`); `MDE_RUNTIME_PORT` (or `MDE_RUNTIME_URL`) for the runtime; `MDE_PERSISTENCE` and `MDE_LOG_LEVEL`; and, only for `postgres`, the `DB_*` settings. `DB_MODE=docker` uses the named, workspace-labeled container and persistent volume; `DB_MODE=external` uses an explicitly configured PostgreSQL server. For a missing login, optionally set `DB_ADMIN_USER` and `DB_ADMIN_PASSWORD` for `db:create`: it creates `DB_USER` with `DB_PASSWORD` and makes it the owner of a new database. Existing logins, passwords and database ownership are never changed. Changing ports or paths requires rebuilding the pages.

## Local assignment approvals

Open **Assignment requests** as Project Coordinator (or Assign employee to project). Submit the employee, nominated manager, project contact, dates, allocation and billing rate. Employee and People Manager can decide in either order using **Acting as (local demo)**. Once both approve, Client Approver can agree to the fixed rate and start date. Every decision stays in the request history. Rejection closes the request; cancel and resubmit to change terms. The demo seed includes Jordan Lee as a contact for Customer experience refresh.

This workflow uses the existing PostgreSQL database and migration 005; one AssignmentRequest row holds the decisions and history. The small local command handler in backend/assignment-requests.mjs validates and records decisions atomically. Generic runtime writes cannot bypass approval. Pending requests do not reserve capacity. Runtime health checks the project path, and startup launches the installed runtime server directly without a Windows shell wrapper.


## Ad-hoc case work

Open **Cases** as HR Administrator, People Manager or Project Coordinator. Create a case, link existing business records under **Related records**, then add tasks. Use **Edit / Assign task** to change details or type, or to make an Employee or ClientContact Responsible; **Complete task** records the completion date. Comments retain their author's demo role and creation time. Case lists can also be opened from a business record's **View cases** link. Cases are shared; related records keep their original access permissions.

Cases and tasks are work items of the Method's `work-items` Feature (method/optional-features/collaboration/work-items.md), realized by the MDE runtime's classes; `backend/WorkItems.ts` adds this capability's rules (case structure, one Responsible). A task's type is Task or Follow-up, from a seeded list. No sequencing, notification delivery or case closure is implied. The runtime stamps authors and timestamps and keeps every work item's history. PostgreSQL databases apply migration 007 (the `wi_` tables and the initial lists) through normal startup; it refuses to run while the old case tables hold records.

The grants are derived by `mde authorization` from the use cases, the Feature's concepts included (by their Feature's file, in each use case's Invoked Entity Operations). `node --test tests/case-activities.test.mjs` runs its HTTP/runtime regression against an isolated persistent JSON store.

## Online help

Every page has the user guide ([docs/user-guide.md](docs/user-guide.md)) beside it: the page's section, and what the design says of the page for the role (the actions it may take, the fields, the rules that may refuse it). The runtime serves it (`@ai-mde/help`, `/help/route?path=`); `frontend/src/main.tsx` puts `<HelpPanel>` beside `<main>`, loading through `frontend/src/data.ts` (`helpFor`). The guide's screenshots, `docs/screenshots/<page>.png`, are taken by `tests/browser/user-guide.spec.ts` on every run.
