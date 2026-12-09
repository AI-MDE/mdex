// What an application says of itself (mde specs/design/framework/runtime-schemas.md): its definitions, one per runtime
// schema, each valid against it, so the application is fully discoverable.
//
//   GET /meta                 { application, runtime, parts: [{ part, schema, url, schemaUrl }] }
//   GET /meta/ui              the UI definition (specs/design/ui.json, runtime schema ui.schema.json)
//   GET /meta/ui/schema       ui.schema.json itself
//   GET /meta/ui/catalog      the page catalog: the UI's pages resolved against the data model and access control
//
// The other parts (data model, use cases, workflow, access control) are added one at a time, each with its schema.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UiDefinition, UI_SCHEMA_ID } from "../meta/UiDefinition.ts";
import type { PageCatalog } from "../meta/PageCatalog.ts";

const RUNTIME_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json"), "utf8")).version as string; }
  catch { return "unknown"; }
})();

export class MetaApi {
  readonly #application: string;
  readonly #ui: UiDefinition;
  readonly #catalog: () => PageCatalog;

  constructor({ application, ui, catalog }: { application: string; ui: UiDefinition; catalog: () => PageCatalog }) {
    this.#application = application;
    this.#ui = ui;
    this.#catalog = catalog;
  }

  /** The answer for a path under /meta; undefined when there is nothing there. */
  answer(pathname: string): unknown {
    switch (pathname) {
      case "/meta": return this.index();
      case "/meta/ui": return this.#ui.toJSON();
      case "/meta/ui/schema": return UiDefinition.schema();
      case "/meta/ui/catalog": return this.#catalog().toJSON();
      default: return undefined;
    }
  }

  index() {
    return {
      application: this.#application,
      runtime: { package: "@ai-mde/runtime", version: RUNTIME_VERSION },
      parts: [
        { part: "ui", schema: UI_SCHEMA_ID, url: "/meta/ui", schemaUrl: "/meta/ui/schema", views: { catalog: "/meta/ui/catalog" } },
      ],
    };
  }
}
