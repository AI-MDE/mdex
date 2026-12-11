# @omnibuilder/runtime

The MDE runtime: it runs an application from its design, with no generated code. It loads the application's model (the capability designs, with the meaning compiled from the requirements), keeps the records (a JSON file, or the application's PostgreSQL database), checks every change against the design's rules and the generated Authorization, and serves one HTTP API.

How it is built, and the layers, are in [architecture.md](architecture.md). The full architectural overview, with what is built and what is proposed (an `Application` base class as the seed object, components wired by a small container), is [docs/runtime-application-architecture.md](../../docs/runtime-application-architecture.md), with the lifecycle contract in [docs/portable-application-lifecycle.md](../../docs/portable-application-lifecycle.md).

## Use

```js
import { loadApplication } from "@omnibuilder/runtime/meta";
import { startRuntime } from "@omnibuilder/runtime/server";

const model = await loadApplication("path/to/app/specs", { methodDir: "path/to/mde/method" });
await startRuntime({ project: "path/to/app", port: 3092, methodDir: "path/to/mde/method" });
```

An application with code of its own extends `Application` in `app/backend/app.ts` (its Entity Classes, its components, its transaction hooks), and the runtime runs that class: see [§13 of the overview](../../docs/runtime-application-architecture.md#13-how-it-starts).

| Import | What |
|---|---|
| `@omnibuilder/runtime` | what an application's own code extends and uses: `Application`, `EntityClass`, `Context`, `Feature`, `GrantAuthorizer`, the work-item classes, `BusinessEvents` |
| `@omnibuilder/runtime/app` | `Application`, `Component`, `Container` (components and adapter plugins), `Config` |
| `@omnibuilder/runtime/events` | the business events' parts: catalog, recorder, outbox, subscriptions, dispatcher, consumers |
| `@omnibuilder/runtime/work` | the work-item concepts' Entity Classes, `Target`, `MyWork` |
| `@omnibuilder/runtime/meta` | the meta component: `loadApplication`, `loadModel`, the rule conditions |
| `@omnibuilder/runtime/engine` | `Engine` (`createEngine`), `EntityClass`, `loadSeed` |
| `@omnibuilder/runtime/store` | `createStore` (JSON or PostgreSQL), `JsonStore`, `PostgresStore`, `runtimeEnvironmentOf` |
| `@omnibuilder/runtime/api` | `createRoutes`, the HTTP API |
| `@omnibuilder/runtime/auth` | `RuntimeAuth` (who is calling), `RuntimeUserStore`, `UserAccountMappings`, `UserAccountReconciler`: authentication and users, on [@omnibuilder/auth](../auth/README.md) |
| `@omnibuilder/runtime/server` | `startRuntime`, the runtime on its own port |
| `@omnibuilder/runtime/json-schema` | `validateJson` |
| `@omnibuilder/runtime/model-types` | the model's types |
| `@omnibuilder/runtime/testing` | `runScenarios`: an application's Gherkin scenarios, in the generic steps, against its runtime; the `mdex-scenarios` command |

The Method's schema and Feature catalog come from the application's own Method copy (`<project>/method/`), else from `methodDir`.

## Scenarios

An application writes its business-rule scenarios in Gherkin, in the generic steps the runtime gives (`src/testing/steps.ts`), in `app/tests/features/*.feature`:

```gherkin
@rule:assignment-commitment
Scenario: Adding 1% on a day already allocated 100% is refused
  Given these ProjectAssignments exist:
    | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
    | Research       | 2026-03-01 | 2026-03-31 | 100               | Maya Chen | Rollout   |
  When the projectCoordinator creates a ProjectAssignment:
    | responsibility | startDate  | endDate    | allocationPercent | assigns   | belongsTo |
    | Review         | 2026-03-15 | 2026-03-15 | 1                 | Maya Chen | Atlas     |
  Then it is refused 422 by rule assignment-commitment
```

`mdex-scenarios [project]` runs them:
- each scenario on an empty store of its own: in memory, and, when the application's `.env` names a database, again on a database made from its migrations and dropped after;
- seeded records are made as the system, and actions go through the API as the role named;
- it writes a Cucumber JSON report (`evidence/tests/scenarios.json`) and the runtime's log for the run (`evidence/tests/logs/scenarios.log`), and exits 1 when a scenario fails.

The steps:
- `these <Entities> exist:`;
- `the <role> creates a <Entity>:`, `updates the <Entity> "<label>":`, `deletes the <Entity> "<label>"`, `runs <operation> on the <Entity> "<label>"`;
- `it is accepted`;
- `it is refused [<status>] [as forbidden|not found|a conflict|a duplicate|invalid] [by rule <id>]`;
- `the <Entity> "<label>" has:`, `there are <n> <Entities>`.

Columns are attribute names or titles. A reference is its record's label or id, and a role is its id or title.

## Develop

- From the repository's root, `npm ci` (which builds every package), then `npm run build` after a change: compiles the TypeScript source to `dist/` (JS and types), which is what the package exports. `npm run watch` rebuilds on change.
- `npm test`: runs the tests on the source.
- `npm run typecheck`.

The MDE tools (CLI and Workbench) depend on this package.
