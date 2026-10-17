# @ai-mde/runtime

The MDE runtime: it runs an application from its design, with no generated code. It loads the application's model (the capability designs, with the meaning compiled from the requirements), keeps the records (a JSON file, or the application's PostgreSQL database), checks every change against the design's rules and the generated Authorization, and serves one HTTP API.

How it is built, and the layers, are in [architecture.md](architecture.md). Where it is going (an `Application` base class as the seed object, `EntityClass`, components wired by a small container, the context, transaction hooks) is the proposal in the MDE repository, `work/current/runtime-application-architecture.md`.

## Use

```js
import { loadApplication } from "@ai-mde/runtime/meta";
import { startRuntime } from "@ai-mde/runtime/server";

const model = await loadApplication("path/to/app/specs", { methodDir: "path/to/mde/method" });
await startRuntime({ project: "path/to/app", port: 3092, methodDir: "path/to/mde/method" });
```

| Import | What |
|---|---|
| `@ai-mde/runtime/meta` | the meta component: `loadApplication`, `loadModel`, the rule conditions |
| `@ai-mde/runtime/engine` | `createEngine`, `loadSeed` |
| `@ai-mde/runtime/store` | `createStore` (JSON or PostgreSQL), `JsonStore`, `PostgresStore`, `runtimeEnvironmentOf` |
| `@ai-mde/runtime/api` | `createRoutes`, the HTTP API |
| `@ai-mde/runtime/server` | `startRuntime`, the runtime on its own port |
| `@ai-mde/runtime/json-schema` | `validateJson` |
| `@ai-mde/runtime/model-types` | the model's types |

The Method's schema and Feature catalog come from the application's own Method copy (`<project>/method/`), else from `methodDir`.

## Develop

- `npm install`, then `npm run build`: compiles the TypeScript source to `dist/` (JS and types), which is what the package exports. `npm run watch` rebuilds on change.
- `npm test`: runs the tests on the source.
- `npm run typecheck`.

The MDE tools (CLI and Workbench) depend on this package.
