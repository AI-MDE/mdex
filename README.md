# mdex

The MDE runtime and the applications that run on it, in one repository.

| Folder | What | Published |
|---|---|---|
| [packages/runtime](packages/runtime) | `@ai-mde/runtime`: runs an application from its design (model, engine, store, HTTP API, scenarios) | yes, to npm |
| [apps/hr-prototypex](apps/hr-prototypex) | HR-Prototype on the runtime: React and Carbon pages, an Entity Class, business-rule scenarios | no |

## Docs

- [The runtime and the application](docs/runtime-application-architecture.md): the proposal, with the Application as the seed object, components, the base EntityClass, the context, transactions, and how it realizes the lifecycle contract.
- [Portable application lifecycle contract](docs/portable-application-lifecycle.md): what must happen at each lifecycle point, in what order, on any stack (MDEX, NestJS, …).
- [Case work, ad-hoc and process](docs/case-work.md): cases, linked business records, assigned activities and comments as a runtime component an application enables; ad-hoc and BPMN modes; users.
- [Business events](docs/business-events.md): declared in the design, recorded in the transaction that produced them, delivered to notifications, the process engine, case work and other systems after commit.
- [Authentication and users](docs/authentication.md): `@ai-mde/auth`, users linked to the records that are people, sessions, the NestJS adapter.

The packages are published, `@ai-mde/auth` first (`npm run publish:auth`, then `npm run publish:runtime`). The root package and the applications are private.

## Work in it

```sh
npm run install:all     # the packages' dependencies (npm workspaces, which also builds them) and the app's
npm run build           # compile @ai-mde/auth, then the runtime (packages/*/dist), which the app and the MDE tools import
npm test                # the packages' tests (auth, then the runtime)
npm run scenarios       # the app's business-rule scenarios, on JSON (and PostgreSQL when its .env names a database)
```

The app depends on the runtime by path (`file:../../../packages/runtime`), so a change to the runtime reaches it after `npm run build`. The app is not an npm workspace: its scripts use the tools in its own `node_modules`.

The MDE tools (the `mde` CLI and the Workbench, in the `mde` repository) depend on `packages/runtime` the same way.
