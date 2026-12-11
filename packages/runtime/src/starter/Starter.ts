// The starter: the files every application on the runtime begins with, so no build writes its own
// tooling (mde specs/architecture/framework-first.md, step 3). `mde init --stack mde-runtime` writes
// them; an application then holds only its design, its subclasses, and what the framework does not give.
//
//   package.json          the App Runner's commands (mdex-app), the tests, the framework by path or version
//   app/backend/app.ts    the application's class, extending Application, with no Entity Class yet
//   app/frontend/         index.html, Vite's configuration, the pages (the framework's: @omnibuilder/pages' RuntimeApp),
//                         and the one data-access module, for pages of the application's own
//   app/tests/            a first test: the running application is healthy
//   tsconfig.json, .gitignore lines, .env lines (the runtime's port, authentication)
//
// Files the folder already has are not overwritten: `files()` gives them all; the caller writes those missing.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type StarterOptions = {
  /** The application's name (its folder's, by default). */
  name: string;
  /** The application's folder: framework packages found by path are given relative to it. */
  project: string;
};

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export class Starter {
  readonly name: string;
  readonly project: string;

  constructor({ name, project }: StarterOptions) {
    this.name = name;
    this.project = path.resolve(project);
  }

  /** Every file of the starter, by its path in the application's folder. */
  files(): Record<string, string> {
    return {
      "package.json": this.#packageJson(),
      "tsconfig.json": JSON.stringify({ compilerOptions: { target: "ES2023", module: "NodeNext", moduleResolution: "NodeNext", jsx: "react-jsx", allowImportingTsExtensions: true, noEmit: true, strict: true, skipLibCheck: true, types: ["node"] }, include: ["app"] }, null, 2) + "\n",
      "app/backend/app.ts": APP_TS(this.#className()),
      "app/frontend/index.html": INDEX_HTML(this.name),
      "app/frontend/vite.config.ts": VITE_CONFIG(this.#inRepository("pages") ? path.relative(path.join(this.project, "app", "frontend"), this.#inRepository("pages")!).split(path.sep).join("/") : null),
      "app/frontend/src/main.tsx": MAIN_TSX,
      "app/frontend/src/pages.d.ts": PAGES_TYPES,
      "app/frontend/src/api.ts": API_TS,
      "app/tests/health.test.ts": HEALTH_TEST,
    };
  }

  /** Lines the application's .gitignore needs. */
  // .env holds this machine's settings and, with logins, the session secret (AUTH_SECRET): never committed.
  gitignore(): string[] { return [".env", "node_modules/", "app/data/data.json", "app/logs/", "app/frontend/dist/"]; }

  /** Settings the application's .env needs, with their defaults. */
  env(): string[] {
    return [
      "# The application: one process on one port (its API, its pages, its records). mdex-app start runs it.",
      "MDE_RUNTIME_PORT=3092",
      "# Where mde probe calls the application's API (the runtime serves /api/__mde/operations and /api/__mde/session)",
      "MDE_PROBE_URL=http://127.0.0.1:3092/api",
      "# Authentication: none (a role chosen per request, on this machine only) until an entity applies user-account; then local logins.",
      "AUTH_MODE=none",
      "# A super-user passes every authorization check (business rules still hold): name its role. With AUTH_MODE=none, only with NODE_ENV=development.",
      "# AUTH_SUPER_USER_ROLE=superUser",
    ];
  }

  /** The application's class name: its name in PascalCase. */
  #className(): string {
    const words = this.name.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
    const name = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("") || "App";
    return /^[0-9]/.test(name) ? `App${name}` : name;
  }

  // A framework package's folder, when the framework is used from its repository (mdex/packages/<pkg>); else null.
  #inRepository(pkg: string): string | null {
    const dir = path.join(path.dirname(RUNTIME_DIR), pkg);
    const repository = fs.existsSync(path.join(path.dirname(RUNTIME_DIR), "..", "package.json")) && !RUNTIME_DIR.includes(`${path.sep}node_modules${path.sep}`);
    return repository && fs.existsSync(path.join(dir, "package.json")) ? dir : null;
  }

  // A framework package: by path while the framework is used from its repository, else by version.
  #dependency(pkg: string): string {
    const dir = this.#inRepository(pkg);
    if (dir) return `file:${path.relative(this.project, dir).split(path.sep).join("/")}`;
    const version = JSON.parse(fs.readFileSync(path.join(RUNTIME_DIR, "package.json"), "utf8")).version;
    return pkg === "runtime" ? `^${version}` : "*";
  }

  #packageJson(): string {
    return JSON.stringify({
      name: this.name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "app",
      private: true,
      version: "0.1.0",
      type: "module",
      engines: { node: ">=24" },
      scripts: {
        start: "mdex-app start", stop: "mdex-app stop", status: "mdex-app status", restart: "mdex-app restart",
        build: "mdex-app build", verify: "mdex-app verify",
        // The Method's script roles (method/features/server/app-runtime-scripts.md), which mde verify and the
        // Workbench call by role: the App Runner fills each.
        "mde:install": "npm install", "mde:build": "mdex-app build", "mde:test": "mdex-app test",
        "mde:start": "mdex-app start", "mde:health": "mdex-app status",
        dev: "node app/backend/app.ts",
        // The records back to the seed: the next start loads app/data/seed.json again.
        reset: "node -e \"require('fs').rmSync('app/data/data.json',{force:true})\"",
        test: "node --test --test-concurrency=1 \"app/tests/*.test.ts\"",
      },
      dependencies: {
        "@omnibuilder/runtime": this.#dependency("runtime"),
        "@omnibuilder/auth": this.#dependency("auth"),
        "@omnibuilder/help": this.#dependency("help"),
        "@omnibuilder/pages": this.#dependency("pages"),
        react: "^19.2.0",
        "react-dom": "^19.2.0",
      },
      devDependencies: {
        "@types/node": "^24.0.0", "@types/react": "^19.0.0", "@types/react-dom": "^19.0.0",
        "@vitejs/plugin-react": "^5.0.0", typescript: "^5.9.0", vite: "^7.1.0",
      },
    }, null, 2) + "\n";
  }
}

const APP_TS = (className: string) => `// The application on the MDE runtime: only what its design cannot say. The runtime runs the rest
// from specs/design/. Add an Entity Class (a subclass of EntityClass, in its own file) for an entity
// with a code rule, a custom operation or a hook, and name it in entityClasses.
//
//   npm start    (mdex-app start: in the background, until npm stop)
//   npm run dev  (this file, in the foreground)
import { Application } from "@omnibuilder/runtime";

export class ${className} extends Application {
  entityClasses = {};
}

if (import.meta.main) Application.main(${className});
`;

const INDEX_HTML = (name: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${name.replace(/[<&]/g, "")}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

// `pages`: the folder of @omnibuilder/pages, relative to app/frontend, when the framework is used from its repository
// (linked from outside the application's folder, so Vite may serve its files too); null when it is installed.
const VITE_CONFIG = (pages: string | null) => `import { defineConfig${pages ? ", searchForWorkspaceRoot" : ""} } from "vite";
import react from "@vitejs/plugin-react";${pages ? `
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));` : ""}

// The runtime serves these pages on its own port, through Vite in development (one origin: no proxy).
export default defineConfig({
  plugins: [react()],
  // One React, the application's, for the framework's pages too.
  resolve: { dedupe: ["react", "react-dom"] },${pages ? `
  // @omnibuilder/pages is linked from the framework's repository, outside this folder.
  server: { fs: { allow: [searchForWorkspaceRoot(here("../..")), here(${JSON.stringify(pages + "/")})] } },` : ""}
});
`;

// The whole application drawn from the model by the framework's pages (@omnibuilder/pages): a profile page for each root
// entity, an entity's compositions shown in place. The application adds pages of its own only where these do not serve.
const MAIN_TSX = `// The application's pages, drawn by the framework (@omnibuilder/pages) from the runtime's model: a profile page for each
// root entity (its list, the chosen record, the records that belong to it), the actions each role may run. Pages of its
// own go in <RuntimeApp pages={{ ... }} />, by id, over the profiles. With no logins, ?role=<role> names who is acting.
import { createRoot } from "react-dom/client";
import { RuntimeApp } from "@omnibuilder/pages/react";
import "@omnibuilder/pages/page.css";

createRoot(document.getElementById("root")!).render(<RuntimeApp />);
`;

// The framework's pages are JavaScript: what the application uses of them, typed.
const PAGES_TYPES = `declare module "@omnibuilder/pages/react" {
  import type { JSX } from "react";
  /** The application drawn from the runtime's model; pages of its own by id; headers when there are no logins. */
  export function RuntimeApp(props: { origin?: string; headers?: Record<string, string>; pages?: Record<string, unknown> }): JSX.Element;
}
declare module "@omnibuilder/pages/page.css";
`;

const API_TS = `// The one data-access module: every page reads and writes through it. The runtime is this page's own origin.
// Each call carries a correlation ID (X-Correlation-Id), so one action is followed from the page through the API,
// the engine, the store, the history and the events; a refusal's error carries it back.
export type Model = { entities: Record<string, { name: string; title?: string; plural?: string }> };

/** A refusal or failure, with the request's correlation ID to find it in the log and the monitor. */
export class ApiError extends Error {
  readonly correlationId: string | null;
  constructor(message: string, correlationId: string | null) { super(message); this.correlationId = correlationId; }
}

const call = (url: string, init: RequestInit = {}) =>
  fetch(url, { credentials: "include", ...init, headers: { ...(init.headers as Record<string, string>), "X-Correlation-Id": crypto.randomUUID() } });

async function answer<T>(r: Response): Promise<T> {
  const data = r.status === 204 ? {} : await r.json();
  if (!r.ok) throw new ApiError((data as { message?: string }).message || "The request failed.", r.headers.get("X-Correlation-Id"));
  return data as T;
}

export const model = () => call("/model").then((r) => answer<Model>(r));
export const list = <T,>(entity: string) => call(\`/api/\${entity}\`).then((r) => answer<T[]>(r));
export const get = <T,>(entity: string, id: string) => call(\`/api/\${entity}/\${encodeURIComponent(id)}\`).then((r) => answer<T>(r));
export const run = <T,>(entity: string, operation: string, body: unknown) =>
  call(\`/api/\${entity}/\${operation}\`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => answer<T>(r));
`;

const HEALTH_TEST = `// The running application answers, for this project (mdex-app verify starts it and sets MDE_APP_URL).
import test from "node:test";
import assert from "node:assert/strict";

const url = process.env.MDE_APP_URL ?? \`http://127.0.0.1:\${process.env.MDE_RUNTIME_PORT ?? 3092}\`;

test("the application is healthy", async () => {
  const health = await (await fetch(\`\${url}/health\`)).json();
  assert.equal(health.status, "healthy");
});
`;
