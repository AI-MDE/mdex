// The application's API as OpenAPI 3.1, generated from its model (mde specs/design/framework/runtime-schemas.md, the
// `api` part; the Method's openapi-contract Feature; the runtime roadmap's "OpenAPI from the design"). Every route the
// runtime serves for the model (routes.ts), never hand-written, so it cannot drift from what runs:
//
//   GET    /api/<Entity>            list (an attribute as a query parameter filters)
//   GET    /api/<Entity>/{id}       get
//   POST   /api/<Entity>            create
//   PATCH  /api/<Entity>/{id}       update (partial)
//   DELETE /api/<Entity>/{id}       delete
//   POST   /api/<Entity>/<operation> { id, … }   a transition or a custom operation
//
// Each operation: its id (`<Entity>.<operation>`), its title, the rules it can refuse with (`x-mde-rules`), the roles the
// access control gives it (`x-mde-roles`), and the runtime's refusal body for every 4xx.
import type { EntityDefinition } from "./model-types.ts";

type Schema = Record<string, unknown>;
type Field = { type?: string; label?: string; description?: string; values?: string[]; entity?: string; required?: boolean; generated?: boolean; readOnly?: boolean; default?: unknown; source?: { type?: string } };
type Operation = { action?: string; title?: string; description?: string; inputs?: string[]; refusals?: Record<string, { status?: number; code?: string } | undefined> };

// The runtime's attribute types as JSON Schema.
const TYPE_OF: Record<string, Schema> = {
  uuid: { type: "string", format: "uuid" }, string: { type: "string" }, number: { type: "number" }, boolean: { type: "boolean" },
  date: { type: "string", format: "date" }, datetime: { type: "string", format: "date-time" }, object: { type: "object" },
};
const REFUSAL = { $ref: "#/components/schemas/Refusal" };
const refusal = (description: string) => ({ description, content: { "application/json": { schema: REFUSAL } } });

export class OpenApiDocument {
  readonly document: Schema;

  constructor(document: Schema) {
    this.document = document;
  }

  /** The API of a model's entities; `info` names the application and its version. */
  static build(entities: Map<string, EntityDefinition>, info: { title: string; version: string }): OpenApiDocument {
    const schemas: Record<string, Schema> = {
      Refusal: {
        type: "object", required: ["code", "message"],
        description: "A refusal: its status and fixed code; a business rule's names the rule.",
        properties: {
          code: { type: "string", enum: ["invalid-input", "unauthenticated", "forbidden", "not-found", "conflict", "duplicate", "business-rule", "unexpected"] },
          message: { type: "string" }, rule: { type: "string" }, violations: { type: "array", items: {} },
        },
      },
    };
    const paths: Record<string, Record<string, Schema>> = {};
    for (const [name, e] of entities) {
      schemas[name] = OpenApiDocument.#record(name, e);
      schemas[`${name}Input`] = OpenApiDocument.#input(e);
      const at = `/api/${name}`, one = `${at}/{id}`;
      const idParam = { name: "id", in: "path", required: true, schema: { type: "string" } };
      for (const [op, o] of Object.entries((e.operations ?? {}) as Record<string, Operation>)) {
        const meta = OpenApiDocument.#operation(name, op, o, e);
        switch (o.action) {
          case "list":
            (paths[at] ??= {}).get = { ...meta, parameters: Object.keys(e.attributes ?? {}).map((a) => ({ name: a, in: "query", required: false, schema: { type: "string" }, description: "Records whose value is this." })),
              responses: { 200: { description: "The records.", content: { "application/json": { schema: { type: "array", items: { $ref: `#/components/schemas/${name}` } } } } }, ...OpenApiDocument.#refusals(o) } };
            break;
          case "get":
            (paths[one] ??= {}).get = { ...meta, parameters: [idParam], responses: { 200: OpenApiDocument.#one(name, "The record."), 404: refusal("No such record."), ...OpenApiDocument.#refusals(o) } };
            break;
          case "create":
            (paths[at] ??= {}).post = { ...meta, requestBody: OpenApiDocument.#body(`${name}Input`), responses: { 201: OpenApiDocument.#one(name, "Created."), ...OpenApiDocument.#refusals(o) } };
            break;
          case "update":
            (paths[one] ??= {}).patch = { ...meta, parameters: [idParam], requestBody: OpenApiDocument.#body(`${name}Input`, "Only the attributes to change."), responses: { 200: OpenApiDocument.#one(name, "Changed."), 404: refusal("No such record."), ...OpenApiDocument.#refusals(o) } };
            break;
          case "delete":
            (paths[one] ??= {}).delete = { ...meta, parameters: [idParam], responses: { 204: { description: "Deleted." }, 404: refusal("No such record."), ...OpenApiDocument.#refusals(o) } };
            break;
          default: {
            // A transition or a custom operation: the record's id, and the operation's inputs.
            const inputs = Object.fromEntries((o.inputs ?? []).map((i) => [i, OpenApiDocument.#field((e.attributes as Record<string, Field>)?.[i])]));
            paths[`${at}/${op}`] = { post: { ...meta,
              requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["id"], properties: { id: { type: "string", description: `The ${name}'s id.` }, ...inputs } } } } },
              responses: { 200: OpenApiDocument.#one(name, "The record, after."), 404: refusal("No such record."), ...OpenApiDocument.#refusals(o) } } };
          }
        }
      }
    }
    return new OpenApiDocument({
      openapi: "3.1.0",
      info: { title: info.title, version: info.version, description: "Generated by the MDE runtime from the application's design (GET /meta/api)." },
      paths,
      components: {
        schemas,
        securitySchemes: {
          session: { type: "apiKey", in: "cookie", name: "mde_session", description: "The session a login gives (POST /auth/login)." },
          bearer: { type: "http", scheme: "bearer", description: "The session's token, to a client that asks for it." },
        },
      },
      security: [{ session: [] }, { bearer: [] }],
    });
  }

  // An operation's description: its id, its title, the rules it can refuse with, and who may run it.
  static #operation(entity: string, op: string, o: Operation, e: EntityDefinition): Schema {
    const grants = (e as { authorization?: Record<string, Record<string, string>> }).authorization;
    const rules = Object.keys(o.refusals ?? {});
    return {
      operationId: `${entity}.${op}`, tags: [entity],
      summary: o.title ?? `${op} ${entity}`, ...(o.description ? { description: o.description } : {}),
      ...(rules.length ? { "x-mde-rules": rules } : {}),
      "x-mde-roles": grants ? Object.keys(grants[op] ?? {}) : ["*"],
    };
  }

  // The refusals every operation may answer with; a 422 when it can refuse by a business rule.
  static #refusals(o: Operation): Record<string, unknown> {
    return {
      400: refusal("Invalid input."), 401: refusal("Not logged in."), 403: refusal("Not for this caller's roles."),
      ...(Object.keys(o.refusals ?? {}).length ? { 422: refusal(`Refused by a business rule: ${Object.keys(o.refusals ?? {}).join(", ")}.`) } : {}),
    };
  }

  static #one(name: string, description: string) {
    return { description, content: { "application/json": { schema: { $ref: `#/components/schemas/${name}` } } } };
  }

  static #body(schema: string, description?: string) {
    return { required: true, ...(description ? { description } : {}), content: { "application/json": { schema: { $ref: `#/components/schemas/${schema}` } } } };
  }

  // An attribute as JSON Schema: its type, its values, its title; a reference is the other record's id.
  static #field(a: Field | undefined): Schema {
    if (!a) return {};
    const base: Schema = a.type === "enum" ? { type: "string", enum: a.values ?? [] }
      : a.type === "reference" ? { type: "string", description: `The ${a.entity}'s id.` }
      : { ...(TYPE_OF[a.type ?? "string"] ?? { type: "string" }) };
    return { ...base, ...(a.label ? { title: a.label } : {}), ...(a.description && a.type !== "reference" ? { description: a.description } : {}) };
  }

  static #readOnly(field: string, a: Field, e: EntityDefinition): boolean {
    return field === (e.key ?? "id") || !!a.generated || !!a.readOnly || a.source?.type === "feature";
  }

  // A record as the API answers it: every attribute, those the runtime sets read-only, and its references' labels.
  static #record(name: string, e: EntityDefinition): Schema {
    const attrs = (e.attributes ?? {}) as Record<string, Field>;
    return {
      type: "object", title: e.title ?? name, ...(e.description ? { description: e.description } : {}),
      properties: {
        ...Object.fromEntries(Object.entries(attrs).map(([f, a]) => [f, { ...OpenApiDocument.#field(a), ...(OpenApiDocument.#readOnly(f, a, e) ? { readOnly: true } : {}) }])),
        _labels: { type: "object", additionalProperties: { type: "string" }, description: "Each reference's record, by its label (for the references the caller may read)." },
      },
    };
  }

  // What a caller sends to create one: the attributes it sets, the required ones required.
  static #input(e: EntityDefinition): Schema {
    const attrs = Object.entries((e.attributes ?? {}) as Record<string, Field>).filter(([f, a]) => !OpenApiDocument.#readOnly(f, a, e));
    // Required: what the runtime cannot fill itself (no default, not the state, which starts at its initial value).
    const required = attrs.filter(([f, a]) => a.required && a.default === undefined && f !== (e as { stateAttribute?: string }).stateAttribute).map(([f]) => f);
    return { type: "object", properties: Object.fromEntries(attrs.map(([f, a]) => [f, OpenApiDocument.#field(a)])), ...(required.length ? { required } : {}) };
  }

  toJSON(): Schema { return this.document; }
}
