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
import { logLine } from "../services/logging.js";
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

/** The designer's store on the server: a page's layout saved for everyone (or removed), checked; the problems, none: []. */
export type MetaDesigner = { save(pageId: string, entry: { layout: unknown; panels?: unknown } | null): string[] };

export class MetaApi {
  readonly #designer?: MetaDesigner;
  readonly #application: string;
  readonly #ui: UiDefinition;
  readonly #catalog: () => PageCatalog;
  readonly #sources: MetaSources;

  readonly #superUserRole?: string;

  constructor({ application, ui, catalog, sources, designer, superUserRole }: { application: string; ui: UiDefinition; catalog: () => PageCatalog; sources: MetaSources; designer?: MetaDesigner; superUserRole?: string }) {
    this.#superUserRole = superUserRole;
    this.#designer = designer;
    this.#application = application;
    this.#ui = ui;
    this.#catalog = catalog;
    this.#sources = sources;
  }

  /** The answer for a path under /meta; undefined when there is nothing there. */
  /** The UI definition as ui.json now says, read again when it changed on disk; a change that doesn't load is logged, the last good one kept. */
  #current() {
    const problems = this.#ui.refresh();
    if (problems.length) logLine("meta", `the UI's files (ui.json, pages/) changed but do not load, so the last good definition is kept: ${problems.join("; ")}`, "warn");
  }

  answer(pathname: string): unknown {
    this.#current();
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

  /**
   * A change under /meta: the designer saving a page's layout for everyone (PUT /meta/ui/layouts/<page> { layout, panels? })
   * or removing it (DELETE): `{ status, body }`, the page's layouts as they are now, or the problems; undefined: nothing there.
   */
  change(pathname: string, method: string, body?: { layout?: unknown; panels?: unknown }): { status: number; body: unknown } | undefined {
    this.#current();
    const m = /^\/meta\/ui\/layouts\/([a-z][a-z0-9-]*)$/.exec(pathname);
    if (!m || !this.#designer) return undefined;
    if (method === "PUT" && (!body || typeof body.layout !== "object" || !body.layout)) return { status: 400, body: { code: "invalid-input", message: "Send { layout, panels? }.", problems: ["no layout"] } };
    const problems = this.#designer.save(m[1], method === "PUT" ? { layout: body!.layout, ...(body!.panels ? { panels: body!.panels } : {}) } : null);
    if (problems.length) return { status: 400, body: { code: "invalid-input", message: "The layout was not saved.", problems } };
    return { status: 200, body: { page: m[1], layout: this.#ui.toJSON().layouts?.[m[1]] ?? null } };
  }

  index() {
    return {
      application: this.#application,
      // Anyone signed in may design a page and save it for everyone (PUT /meta/ui/layouts/<page>).
      design: !!this.#designer,
      // The role that passes every authorization check, when there is one (AUTH_SUPER_USER_ROLE): the pages show its holder everything.
      ...(this.#superUserRole ? { superUserRole: this.#superUserRole } : {}),
      runtime: { package: "@omnibuilder/runtime", version: RUNTIME_VERSION },
      parts: RuntimeSchemas.all().map((s) => ({
        part: s.part, about: s.about, schema: RuntimeSchemas.id(s), url: `/meta/${s.part}`, schemaUrl: `/meta/${s.part}/schema`,
        ...(s.part === "ui" ? { views: { catalog: "/meta/ui/catalog" } } : {}),
      })),
    };
  }
}
