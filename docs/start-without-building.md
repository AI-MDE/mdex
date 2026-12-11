---
type: decision
title: One port, and no build to start
status: built (2026-10-21: @omnibuilder/runtime 0.9.0, MDE tools 0.3.222, Method 0.3.153; HR-Prototypex on one port); replaces decision 3 of the runtime overview. Still how it works (reviewed 2026-12-09); since 0.18 an application is started with the App Runner (below)
date: 2026-10-21
---

# One port, and no build to start

Two changes, made together because each makes the other simpler.

## 1. One port, in development and in production

An application is **one process on one port**: the runtime serves its API (`/api`, `/auth`, `/help`, `/model`, …) **and its pages**. The Workbench stays a separate program on its own port: it is the developer's tool, never part of the application, and is never deployed with it.

| | Before | Now |
|---|---|---|
| Development | the runtime (`MDE_RUNTIME_PORT`), the pages' Vite server (`WEB_PORT`), the Workbench | the runtime, serving the pages through Vite inside it (hot reload); the Workbench |
| Production | the runtime, and a server for the built pages, on two ports | the runtime, serving the built pages |

- **How the runtime serves the pages.** The application's frontend is `app/frontend/` (its own Vite configuration and `index.html`). In development (any `NODE_ENV` but `production`), the runtime runs Vite in middleware mode inside its own server: a request it does not answer itself goes to Vite, which transforms the pages as they are asked for and hot-reloads them. In production, the runtime serves the built files (`app/frontend/dist/`), with the single-page fallback to `index.html`; when they are missing, or older than the sources, it builds them first.
- **The pages call their own origin:** `/api/…`, with no runtime address to look up (no `config.json`) and no cross-origin requests.
- **Settings:** `MDE_RUNTIME_PORT` is the application's one port. `MDE_SERVE_PAGES=false` turns the pages off, for pages hosted elsewhere (a CDN), which then call the runtime across origins as before (`MDE_RUNTIME_ORIGINS`). An application with no `app/frontend/` serves the API alone.
- **The trade-off:** restarting the runtime (after a change to the application's backend code) restarts the pages' server with it: the browser reloads instead of hot-updating. A change to the pages alone still hot-reloads.

## 2. No build to start

Node runs TypeScript directly, stripping the types, for code written in the syntax that strips (no `enum`, decorators or namespaces: the packages are already written so, `erasableSyntaxOnly`). Browsers cannot, and Vite transforms the pages for them. So nothing needs building before it starts:

| What | Before | Now |
|---|---|---|
| `@omnibuilder/runtime`, `@omnibuilder/auth`, `@omnibuilder/help` | built to `dist/`, which their `exports` named | their `exports` name `src/`; `dist/` is built only when a package is packed for npm (`prepack`, which points `exports` at `dist/` for the package, and `postpack` back), since Node does not strip types inside `node_modules` |
| The MDE tools | `bin/mde.mjs` ran `dist/`, with a copy of the Method made by the build | it runs `src/`, and reads the Method from `mde/method` itself; `dist/` is built only to publish |
| The application's backend (`app.ts`, its Entity Classes) | already loaded as TypeScript | unchanged |
| The application's pages | built by `mde:build`, or by `mde:start` when missing | transformed by Vite as asked for in development; built for production, by the runtime at start when missing or stale |
| The type check (`tsc --noEmit`) | part of every build | a check, run by CI and `mde verify`; never in front of starting |

**What a developer does:** start. Building is for publishing a package (CI) and for a production bundle (done at start when needed).

- **An application made by the starter** (`mde init --stack mde-runtime`, runtime 0.18 on) is run by the **App Runner**: `npm start` (`mdex-app start`) starts it in the background on its port and returns once it answers, and `npm stop`, `npm run status`, `npm run restart` act on it. `npm run build` builds the pages for production, and `npm run verify` starts it, runs its tests and stops it. Its log is `app/logs/app.log`, its record `app/logs/run.json`. The Workbench's App view gives the same buttons.
- **An older application** (HR-Prototypex) keeps its `mde:start`, or the Workbench's Start.

## 3. Order of work

1. The packages' `exports` name `src/`; `prepack`/`postpack` swap them for publishing; the workspace's install builds nothing.
2. The tools run from `src/`; their `prepare` no longer builds; `render.yaml` installs without building.
3. The runtime serves the application's pages (Vite in development, the built files in production), on its one port.
4. HR-Prototypex moves onto it: one port, no `web.mjs`, no `config.json`, the pages calling their own origin.
5. The Method: the Prototype Target and the configuration contract (one port; no build to start).
