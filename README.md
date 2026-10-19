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

Only `packages/runtime` is published (`npm run publish:runtime`). The root package and the applications are private.

## Work in it

```sh
npm run install:all     # the runtime's and the app's dependencies
npm run build           # compile the runtime (packages/runtime/dist), which the app and the MDE tools import
npm test                # the runtime's tests
npm run scenarios       # the app's business-rule scenarios, on JSON (and PostgreSQL when its .env names a database)
```

The app depends on the runtime by path (`file:../../../packages/runtime`), so a change to the runtime reaches it after `npm run build`. The app is not an npm workspace: its scripts use the tools in its own `node_modules`.

The MDE tools (the `mde` CLI and the Workbench, in the `mde` repository) depend on `packages/runtime` the same way.
