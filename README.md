# mdex

The MDE runtime and the applications that run on it, in one repository.

| Folder | What | Published |
|---|---|---|
| [packages/runtime](packages/runtime) | `@omnibuilder/runtime`: runs an application from its design (model, engine, stores, HTTP API, `/meta`, business events, work items, scenarios), with the starter and the App Runner (`mdex-app`) | not yet |
| [packages/auth](packages/auth) | `@omnibuilder/auth`: users linked to the records that are people, login, sessions; Node and NestJS adapters | not yet |
| [packages/help](packages/help) | `@omnibuilder/help`: online help, the user guide beside the page; Node and NestJS adapters, a React panel | not yet |
| [packages/pages](packages/pages) | `@omnibuilder/pages`: the framework's pages, drawn from the runtime's model by convention (a profile page for each root entity, `RuntimeApp`), or written as JSON on a layout tree, with a designer; filters, charts, help, and panel types an application adds | not yet |
| [apps/hr-prototypex](apps/hr-prototypex) | HR-Prototype on the runtime: React and Carbon pages, Entity Classes, scenarios, its user guide | no |
| [apps/skeleton](apps/skeleton) | the framework's smoke test: a tiny application with what agents rely on (logins, rules, roles, a composition); `mde prepare` runs it before preparing a project | no |
| [apps/pages-demo](apps/pages-demo) | the framework's demo: hr-runtime's design with every page the framework's, and a Kanban and a Gantt chart of its own (`npm run demo:pages`, port 3094) | no |

## Docs

- [**Building an application on the runtime**](docs/building-an-application.md): the one page to read before building one: what you write (the design, Entity Classes, seed, tests), its formats with an example, and what the framework already does. Read it instead of the source.
- [The runtime and the application](docs/runtime-application-architecture.md): the architectural overview, what is built and what is proposed: the processes, the components, the model, the engine and Entity Classes, transactions, storage, authentication, the API, how it starts, and the status.
- [Architecture principles](docs/architecture-review-principles.md) and [findings](docs/architecture-review-findings.md): the rules the runtime is held to, and where it stands against them.
- [Portable application lifecycle contract](docs/portable-application-lifecycle.md): what must happen at each lifecycle point, in what order, on any stack.
- [Authentication and users](docs/authentication.md): `@omnibuilder/auth`, users linked to the records that are people, sessions, the NestJS adapter.
- [Business events](docs/business-events.md): declared in the design, recorded in the transaction that produced them, delivered after commit.
- [Case work and work items](docs/case-work.md): work items in a hierarchy, typed assignments, links and comments, contributed by the `work-items` Feature; ad-hoc and process modes.
- [Start without building](docs/start-without-building.md): one port, nothing built to start, and the App Runner.
- [Process management](docs/Process_Management_Architecture.md): BPMN processes on work items, behind the runtime's `ProcessEngine` port (on hold; workflow is OWF's).
- [Online help](docs/online-help.md): the user guide beside each page.
- [List search](docs/list-search.md): searching a list by field, with the sort in the same box: on the server, proposed; the pages' Filter panel does part of it in the browser.
- [Roadmap](docs/roadmap.md): what was built lately and what is next: the pages' remaining extension points, related records in one read, multi-record transactions, search and pagination on the server, and, to consider, GraphQL beside REST.

## Work in it

```sh
npm ci                  # the packages' dependencies (npm workspaces); nothing is built
npm test                # every package's tests: auth, help, the runtime, the pages
npm run typecheck       # the type check (CI runs it, with the build)
npm run build           # dist/, only to publish (npm pack runs it); nothing else needs it
npm run scenarios       # HR-Prototypex's scenarios, on JSON (and PostgreSQL when its .env names a database)
```

**Nothing is built to run.** The packages' `exports` name their source (`src/`), which Node runs by stripping the types; a package packed for npm (`npm pack`, `npm publish`) is built and names `dist/` instead ([start-without-building.md](docs/start-without-building.md)). An application is not a workspace: install it on its own (`cd apps/hr-prototypex/app && npm ci`, or `npm run mde:install` there, which adds Playwright's browser), after the root, since it uses the packages by path (`file:../../../packages/runtime`, `…/help`); a change to a package reaches it at once. On a server, `npm ci` in both places after every pull, so a new dependency is installed.

The MDE tools (the `mde` CLI and the Workbench, in the `mde` repository) use `packages/runtime` the same way, by path: a deployment of the tools brings this repository beside them (the `mde` repository's `render.yaml`).

CI ([architecture-ci.yml](.github/workflows/architecture-ci.yml)) installs, builds and tests every package on each push to `main`.
