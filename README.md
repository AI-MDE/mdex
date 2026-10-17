# mdex

The MDE runtime and the applications that run on it, in one repository.

| Folder | What | Published |
|---|---|---|
| [packages/runtime](packages/runtime) | `@ai-mde/runtime`: runs an application from its design (model, engine, store, HTTP API, scenarios) | yes, to npm |
| [apps/hr-prototypex](apps/hr-prototypex) | HR-Prototype on the runtime: React and Carbon pages, an Entity Class, business-rule scenarios | no |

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

## Runtime lifecycle architecture

The proposed Application, transaction, EntityClass and validation lifecycle is documented in [docs/runtime-lifecycle.md](docs/runtime-lifecycle.md). It specifies where mandatory authorization, `beforeQuery`, required-field checks, entity hooks, and transaction completion callbacks belong. **This is an architecture proposal; these new hooks have not yet been implemented.** The HR application is the reference integration test for these contracts.
