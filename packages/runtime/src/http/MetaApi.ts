// What an application says of itself (mde specs/design/framework/runtime-schemas.md): one part per runtime schema
// (meta/RuntimeSchemas.ts), each valid against it, so the application is fully discoverable. It reuses what existed:
//   - the data model and the use cases are the capability designs (specs/design/capabilities/*/design.json), each valid
//     against the capability design schema: `{ designs: [{ capability, design }] }` (its entities, rules, events) and
//     `{ designs: [{ capability, useCases }] }`. GET /model and GET /use-cases stay: the runtime's compiled view of them,
//     the runtime contract (C1, C2) its callers rely on;
//   - access control is specs/design/authorization.json, the Method's format, now with its schema.
//
//   GET /meta                     { application, runtime, parts: [{ part, about, schema, url, schemaUrl }] }
//   GET /meta/<part>              the part: data-model, use-cases, access-control, ui, api (OpenAPI 3.1),
//                                 workflow (the processes, each BPMN 2.0: OWF runs them)
//   GET /meta/<part>/schema       its runtime schema
//   GET /meta/ui/catalog          the page catalog: the UI's pages resolved against the data model and access control
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RuntimeSchemas } from "../meta/RuntimeSchemas.ts";
import type { UiDefinition } from "../meta/UiDefinition.ts";
import type { PageCatalog } from "../meta/PageCatalog.ts";

const RUNTIME_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json"), "utf8")).version as string; }
  catch { return "unknown"; }
})();

/** Each part's definition, read when asked (the model as served, the use cases, the access control file). */
export type MetaSources = {
  dataModel: () => unknown;
  useCases: () => unknown;
  accessControl: () => unknown;
  /** The application's API, as OpenAPI 3.1 (meta/OpenApiDocument.ts). */
  api: () => unknown;
  /** The workflows: each process and its BPMN (meta/WorkflowDefinitions.ts); OWF runs them. */
  workflow: () => unknown;
};

export class MetaApi {
  readonly #application: string;
  readonly #ui: UiDefinition;
  readonly #catalog: () => PageCatalog;
  readonly #sources: MetaSources;

  constructor({ application, ui, catalog, sources }: { application: string; ui: UiDefinition; catalog: () => PageCatalog; sources: MetaSources }) {
    this.#application = application;
    this.#ui = ui;
    this.#catalog = catalog;
    this.#sources = sources;
  }

  /** The answer for a path under /meta; undefined when there is nothing there. */
  answer(pathname: string): unknown {
    if (pathname === "/meta") return this.index();
    if (pathname === "/meta/ui/catalog") return this.#catalog().toJSON();
    const [, , part, rest] = pathname.split("/");
    const schema = RuntimeSchemas.byPart(part);
    if (!schema) return undefined;
    if (rest === "schema") return RuntimeSchemas.schema(schema);
    if (rest !== undefined) return undefined;
    switch (part) {
      case "data-model": return this.#sources.dataModel();
      case "use-cases": return this.#sources.useCases();
      case "access-control": return this.#sources.accessControl() ?? { roles: {} };
      case "api": return this.#sources.api();
      case "workflow": return this.#sources.workflow();
      case "ui": return this.#ui.toJSON();
      default: return undefined;
    }
  }

  index() {
    return {
      application: this.#application,
      runtime: { package: "@ai-mde/runtime", version: RUNTIME_VERSION },
      parts: RuntimeSchemas.all().map((s) => ({
        part: s.part, about: s.about, schema: RuntimeSchemas.id(s), url: `/meta/${s.part}`, schemaUrl: `/meta/${s.part}/schema`,
        ...(s.part === "ui" ? { views: { catalog: "/meta/ui/catalog" } } : {}),
      })),
    };
  }
}
