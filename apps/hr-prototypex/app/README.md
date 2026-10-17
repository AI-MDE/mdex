# HR-Prototype

A local, fictional HR prototype on the MDE runtime, with React and Carbon pages. The application has no backend of its own: the MDE runtime (`mde runtime`) runs it from its design, holds the records, enforces the business rules (the assignment commitment through its Entity Class, `classes/ProjectAssignment.ts`), and serves the pages' data.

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

## MDEX lifecycle reference and acceptance scenarios

The proposed platform lifecycle is specified in [MDEX Runtime Lifecycle](../../../docs/runtime-lifecycle.md). HR-Prototype X serves as the reference test application for entity hooks, required-field validation, transaction commit/rollback behavior, and authorization-aware queries. In particular, the planned `Employee.beforeQuery` example restricts department managers to authorized employee rows, and assignment business-rule scenarios exercise rejection without partial writes. **Those new lifecycle hooks and conditional query interception are not yet implemented**; this section records expected future behavior, not existing capabilities.
