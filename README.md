# mdex

The MDE runtime and the applications that run on it, in one repository.

| Folder | What | Published |
|---|---|---|
| [packages/runtime](packages/runtime) | `@ai-mde/runtime`: runs an application from its design (model, engine, stores, HTTP API, business events, work items, scenarios) | not yet |
| [packages/auth](packages/auth) | `@ai-mde/auth`: users linked to the records that are people, login, sessions; Node and NestJS adapters | not yet |
| [packages/help](packages/help) | `@ai-mde/help`: online help, the user guide beside the page; Node and NestJS adapters, a React panel | not yet |
| [packages/process-bpmn](packages/process-bpmn) | `@ai-mde/process-bpmn`: the runtime's process engine port on BPMN Server: processes on the application's work items, through its API, their state in its database | not yet |
| [vendor/bpmn-server](vendor/bpmn-server) | BPMN Server, vendored from bpmnServer/bpmn-server and refactored for embedding (storage, locks, lifecycle behind ports; [UPSTREAM.md](vendor/bpmn-server/UPSTREAM.md)); the one package that builds before it runs | no |
| [apps/hr-prototypex](apps/hr-prototypex) | HR-Prototype on the runtime: React and Carbon pages, Entity Classes, scenarios, its user guide | no |
| [apps/insurance](apps/insurance) | the process test bed: claims handled by a BPMN process on work items, end to end over HTTP | no |
| [apps/bpmn-standalone](apps/bpmn-standalone) | BPMN Server as a non-MDE application uses it: the legacy API, no MDE dependency | no |

## Docs

- [The runtime and the application](docs/runtime-application-architecture.md): the architectural overview, what is built and what is proposed: the processes, the components, the model, the engine and Entity Classes, transactions, storage, authentication, the API, how it starts, and the status.
- [Architecture principles](docs/architecture-review-principles.md) and [findings](docs/architecture-review-findings.md): the rules the runtime is held to, and where it stands against them.
- [Portable application lifecycle contract](docs/portable-application-lifecycle.md): what must happen at each lifecycle point, in what order, on any stack.
- [Authentication and users](docs/authentication.md): `@ai-mde/auth`, users linked to the records that are people, sessions, the NestJS adapter.
- [Business events](docs/business-events.md): declared in the design, recorded in the transaction that produced them, delivered after commit.
- [Case work and work items](docs/case-work.md): work items in a hierarchy, typed assignments, links and comments, contributed by the `work-items` Feature; ad-hoc and process modes.
- [Process management](docs/Process_Management_Architecture.md): BPMN processes on work items, behind the runtime's `ProcessEngine` port; built on BPMN Server ([@ai-mde/process-bpmn](packages/process-bpmn/README.md); the engine's [completion record](vendor/bpmn-server/bpmn-server-architecture-completion.md)).
- [Online help](docs/online-help.md): the user guide beside each page.
- [List search](docs/list-search.md): proposed: searching a list by field, with the sort in the same box.
- [Roadmap](docs/roadmap.md): what is next: related records in one read, multi-record transactions, OpenAPI, list search, and, to consider, GraphQL beside REST.

## Work in it

```sh
npm ci                  # the packages' dependencies (npm workspaces); nothing is built
npm test                # every package's tests: auth, help, the runtime
npm run typecheck       # the type check (CI runs it, with the build)
npm run build           # dist/, only to publish (npm pack runs it); nothing else needs it
npm run scenarios       # HR-Prototypex's scenarios, on JSON (and PostgreSQL when its .env names a database)
```

**Nothing is built to run**, but for the vendored BPMN Server (`npm run build:bpmn`: it uses TypeScript enums, which Node does not strip). The packages' `exports` name their source (`src/`), which Node runs by stripping the types; a package packed for npm (`npm pack`, `npm publish`) is built and names `dist/` instead ([start-without-building.md](docs/start-without-building.md)). An application is not a workspace: install it on its own (`cd apps/hr-prototypex/app && npm ci`, or `npm run mde:install` there, which adds Playwright's browser), after the root, since it uses the packages by path (`file:../../../packages/runtime`, `…/help`); a change to a package reaches it at once. On a server, `npm ci` in both places after every pull, so a new dependency is installed.

The MDE tools (the `mde` CLI and the Workbench, in the `mde` repository) use `packages/runtime` the same way, by path: a deployment of the tools brings this repository beside them (the `mde` repository's `render.yaml`).

CI ([architecture-ci.yml](.github/workflows/architecture-ci.yml)) installs, builds and tests every package on each push to `main`.
