// The runtime schemas (mde specs/design/framework/runtime-schemas.md): formal artifacts, one per concern, shipped in
// the package's schemas/ folder and exported as @omnibuilder/runtime/schemas/*. An application's part is valid against its
// schema; /meta serves each part and its schema. Most reuse what existed: the data model and the use cases are the
// capability design's schema (the Method's), access control is the Method's authorization format; the UI is new.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateJson } from "./json-schema.js";

const FOLDER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "schemas");

/** The parts an application describes itself by, each with its runtime schema's file. */
export const RuntimeSchema = Object.freeze({
  DataModel: { part: "data-model", file: "capability-design.schema.json", about: "entities, attributes, relationships, states and transitions, operations, rules, events (the capability designs)" },
  UseCases: { part: "use-cases", file: "capability-design.schema.json", about: "use cases: goal, steps, actors, operations (the capability designs)" },
  AccessControl: { part: "access-control", file: "access-control.schema.json", about: "the roles, and who may run each operation (specs/design/authorization.json)" },
  Ui: { part: "ui", file: "ui.schema.json", about: "style, navigation, profile overrides, pages (specs/design/ui.json)" },
  // The workflows: the capability designs' `processes`, each a BPMN 2.0 file (OMG's standard). Workflow is OWF's: OWF runs them.
  Workflow: { part: "workflow", file: "capability-design.schema.json", about: "the processes (the capability designs' processes), each a BPMN 2.0 definition; OWF (bpmnServer4) runs them" },
  // The application's API, as OpenAPI 3.1, generated from the model (OpenApiDocument): its schema is OpenAPI's own,
  // published by the OpenAPI Initiative, named here and not shipped.
  Api: { part: "api", file: null, external: "https://spec.openapis.org/oas/3.1/schema/2022-10-07", about: "the API every operation is served at, as OpenAPI 3.1 (generated from the model)" },
} as const);
export type RuntimeSchemaPart = (typeof RuntimeSchema)[keyof typeof RuntimeSchema];

export class RuntimeSchemas {
  static all(): RuntimeSchemaPart[] { return Object.values(RuntimeSchema); }

  static byPart(part: string): RuntimeSchemaPart | undefined { return RuntimeSchemas.all().find((s) => s.part === part); }

  /** The schema's id, as a definition names it in `$schema`: a shipped schema's, or the external standard's URL. */
  static id(s: RuntimeSchemaPart): string { return "external" in s ? s.external : `@omnibuilder/runtime/schemas/${s.file}`; }

  /** A shipped schema itself; for an external standard, a reference to it. */
  static schema(s: RuntimeSchemaPart): Record<string, unknown> {
    if ("external" in s) return { $ref: s.external, description: `${s.about}: its schema is the external standard's.` };
    return JSON.parse(fs.readFileSync(path.join(FOLDER, s.file), "utf8"));
  }

  /** The problems of a value against a shipped part's schema; none: [] (an external standard's is not checked here). */
  static validate(s: RuntimeSchemaPart, value: unknown): string[] { return "external" in s ? [] : validateJson(value, RuntimeSchemas.schema(s)); }
}
