// The application's model, from its design and nothing else (method/metamodel/design/capability-design.md):
// each capability's design.json, valid against the Method's schema, and the Authorization. The
// design carries the meaning compiled from the requirements (titles, descriptions, business types,
// rules with their conditions, use case steps, role titles), so no requirement is read here.
//
// Where the model lives, and how it is put together, is this module's to know: a client passes the
// application's specs folder and gets the model. Moving the design (to specs/model/), or one day
// linking it to the requirements instead of carrying their meaning, changes this module only.
//
//   loadModel(specsDir) -> { entities, useCases, rules, pages, roles, capabilities, files }
//
// An invalid design does not load: loadModel throws a ModelError listing every problem, by file.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EntityDefinition, EntityMap, ModelField, SourceMap, UseCaseDefinition } from "./model-types.ts";
import type { RuleDefinition } from "./RuleDefinition.ts";
import type { Realization } from "./Realization.ts";
import type { RoleDefinition } from "./RoleDefinition.ts";
import type { PageDesign } from "./PageDesign.ts";
import type { ApplicationModel } from "./ApplicationModel.ts";
import { ModelError, OnModelError } from "./ModelError.ts";
import { validateJson } from "./json-schema.js";
import { applyFeatureContributions } from "./features.ts";
import { deriveRelationships } from "./relationships.ts";
import { transitionsOf } from "./transitions.ts";
import { applyAuthorizationFile } from "./authorization-file.ts";
import { featureRegistry } from "../features/FeatureRegistry.ts";

// Where a Method copy keeps the design schema: since Method 0.6.0 under model/, before it one level up.
const SCHEMA_PATHS = [
  path.join("method", "metamodel", "design", "model", "capability-design.schema.json"),
  path.join("method", "metamodel", "design", "capability-design.schema.json"),
];
const FEATURE_CATALOG = path.join("method", "optional-features", "catalog.json");
// The design format is the runtime's contract (mde specs/architecture/framework-first.md): the runtime
// ships the schema and the Feature catalog it was built for (its runtime schemas, schemas/), used when neither the application nor the
// caller gives a Method copy (an application started by its own `npm start`).
const SCHEMAS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "schemas");
const SHIPPED = { schema: path.join(SCHEMAS, "capability-design.schema.json"), catalog: path.join(SCHEMAS, "feature-catalog.json") };

// The runtime's attribute types for each business type (the requirement's Type).
const RUNTIME_TYPE: Record<string, string> = {
  uuid: "uuid", string: "string", text: "string", number: "number", integer: "number", decimal: "number",
  boolean: "boolean", date: "date", datetime: "datetime", enum: "enum",
  // A JSON value (a process task's form data); what a contributed concept is about (src/work/Target.ts).
  object: "object", target: "target",
};
// The operations the engine carries out from the model alone; any other is the application's code.
const CRUD = new Set(["create", "read", "update", "delete"]);

/** The folder the model is read from. */
export const modelFolder = (specsDir: string) => path.join(specsDir, "design");

/** Whether the application has a design to load: at least one capability design. */
export function hasModel(specsDir: string): boolean {
  return capabilityFiles(specsDir).length > 0;
}

function capabilityFiles(specsDir: string): string[] {
  const root = path.join(modelFolder(specsDir), "capabilities");
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => path.join(root, d.name, "design.json")).filter((f) => fs.existsSync(f)).sort();
}

// A Method file, the first found of `files`: in the application's own Method copy (<project>/method/…),
// else in `methodDir`, the Method folder the caller names (the MDE tools pass the one they ship), else
// the copy the runtime ships (`shipped`).
function methodFile(specsDir: string, files: string[], methodDir?: string, shipped?: string): string | null {
  const project = path.dirname(path.resolve(specsDir));
  for (const file of files) { const own = path.join(project, file); if (fs.existsSync(own)) return own; }
  if (methodDir) for (const file of files) { const given = path.join(methodDir, path.relative("method", file)); if (fs.existsSync(given)) return given; }
  return shipped && fs.existsSync(shipped) ? shipped : null;
}
function findSchema(specsDir: string, methodDir?: string): string {
  const found = methodFile(specsDir, SCHEMA_PATHS, methodDir, SHIPPED.schema);
  if (!found) throw new ModelError([`no ${SCHEMA_PATHS[0].split(path.sep).join("/")} to validate the design against`]);
  return found;
}

// Each Feature id and alias, to its canonical id (method/optional-features/catalog.json).
function featureIds(specsDir: string, methodDir?: string): Map<string, string> {
  const file = methodFile(specsDir, [FEATURE_CATALOG], methodDir, SHIPPED.catalog);
  const ids = new Map<string, string>();
  if (!file) return ids;
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const f of catalog.features || []) { ids.set(f.id, f.id); for (const a of f.aliases || []) ids.set(a, f.id); }
  for (const [alias, id] of Object.entries<string>(catalog.aliases || {})) ids.set(alias, id);
  return ids;
}

// The design catalog's defaults (specs/design/catalog.json): the Features every entity applies,
// and the application's own, each with the parameters the catalog gives it.
function catalogDefaults(specsDir: string, canonical: (id: string) => string) {
  const file = path.join(modelFolder(specsDir), "catalog.json");
  if (!fs.existsSync(file)) return { entity: {}, application: {} };
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  const features = catalog.features || catalog.terms || {};
  const pick = (ids: string[] = []) => Object.fromEntries(ids.map((id) => [canonical(id), features[id]?.parameters ?? true]));
  return { entity: pick(catalog.defaults?.entity), application: pick([...(catalog.defaults?.application || []), ...(catalog.defaults?.app || [])]) };
}

const realizationOf = (features: Record<string, unknown>): Realization => {
  const ids = Object.keys(features);
  return { realized: ids.filter((id) => featureRegistry.realizes(id)), notRealized: ids.filter((id) => !featureRegistry.realizes(id)) };
};

const readJson = (file: string, problems: string[]) => {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { problems.push(`${file}: ${(e as Error).message}`); return null; }
};

/**
 * The application's model, read from its design. The Method's schema and Feature catalog come from
 * the application's own Method copy, else `methodDir`; `schemaFile` overrides where the schema is found.
 */
export function loadModel(specsDir: string, { schemaFile, methodDir, onModelError = OnModelError.Stop }: { schemaFile?: string; methodDir?: string; onModelError?: OnModelError } = {}): ApplicationModel {
  const files = capabilityFiles(specsDir);
  const problems: string[] = [];
  // OnModelError.LeaveOut (the runtime's start, but in production): a fault leaves out the part it is in, never more,
  // and is reported (`designProblems`), so the rest of the application runs while the design is fixed. Nothing is
  // guessed: a part is only left out. OnModelError.Stop (verify, prepare, production): every fault stops the load.
  const leaveOut = onModelError === OnModelError.LeaveOut;
  const left: string[] = [];
  const fault = (problem: string, partLeftOut: () => string) => { if (leaveOut) left.push(`${problem} [left out: ${partLeftOut()}]`); else problems.push(problem); };
  const schema = files.length ? JSON.parse(fs.readFileSync(schemaFile ?? findSchema(specsDir, methodDir), "utf8")) : null;
  const designs: { capability: string; file: string; json: any }[] = [];
  for (const file of files) {
    const unread: string[] = [];
    const json = readJson(file, unread);
    if (!json) { for (const u of unread) fault(u, () => `the capability design ${file}`); continue; }
    const capability = path.basename(path.dirname(file));
    let whole = true;
    for (const p of validateJson(json, schema)) {
      // A fault inside one part (`.useCases.<id>…`, `.entities.<name>…`) leaves that part out; any other, the file.
      const part = String(p).match(/^\.(entities|useCases|pages|rules|events|subscriptions|processes)\.([^.\s:\[]+)/);
      fault(`${file}: ${p || "(the design)"}`, () => {
        if (part && json[part[1]]?.[part[2]] !== undefined) { delete json[part[1]][part[2]]; return `${part[1]}.${part[2]}`; }
        whole = false; return `the capability design ${file}`;
      });
    }
    if (json.capability !== capability) problems.push(`${file}: names the capability ${json.capability}, not its folder's ${capability}`);
    if (whole) designs.push({ capability, file, json });
  }
  if (problems.length) throw new ModelError(problems);

  const entities = Object.assign(new Map<string, EntityDefinition>(), { sourceFiles: new Map<string, string>(), entityClasses: new Map<string, unknown>() }) as EntityMap;
  const useCases = Object.assign(new Map<string, UseCaseDefinition>(), { sourceFiles: new Map<string, string>() }) as SourceMap<UseCaseDefinition>;
  const rules = new Map<string, RuleDefinition>();
  const pages = new Map<string, PageDesign>();
  const project = path.dirname(path.resolve(specsDir));
  const once = (kind: string, map: Map<string, unknown>, name: string, d: { file: string }) => {
    if (map.has(name)) problems.push(`${d.file}: the ${kind} ${name} is designed in more than one capability`);
    return !map.has(name);
  };

  for (const d of designs) for (const [id, r] of Object.entries<any>(d.json.rules || {})) {
    if (once("rule", rules, id, d)) rules.set(id, { id, capability: d.capability, ...r });
  }
  const ids = featureIds(specsDir, methodDir);
  const canonical = (id: string) => ids.get(id) ?? id;
  const defaults = catalogDefaults(specsDir, canonical);
  for (const d of designs) for (const [name, e] of Object.entries<any>(d.json.entities || {})) {
    if (!once("entity", entities, name, d)) continue;
    entities.set(name, entityFrom(name, e, d.capability, rules, { ...defaults.entity, ...Object.fromEntries(Object.entries(e.features || {}).map(([id, o]) => [canonical(id), o ?? true])) }));
    entities.sourceFiles.set(name, path.join(project, e.realizes));
  }
  for (const d of designs) for (const [id, u] of Object.entries<any>(d.json.useCases || {})) {
    if (!once("use case", useCases, u.title, d)) continue;
    useCases.set(u.title, useCaseFrom(id, u, d.capability));
    useCases.sourceFiles.set(u.title, path.join(project, u.realizes));
  }
  for (const d of designs) for (const [id, p] of Object.entries<any>(d.json.pages || {})) {
    if (once("page", pages, id, d)) pages.set(id, { id, capability: d.capability, ...p });
  }
  // An event or a subscription is unique in the application: its id is its contract, and its delivery state.
  const events = new Map<string, any>(), subscriptions = new Map<string, any>();
  for (const d of designs) for (const [id, e] of Object.entries<any>(d.json.events || {})) {
    if (once("event", events, id, d)) events.set(id, { ...e, capability: d.capability });
  }
  for (const d of designs) for (const [id, s] of Object.entries<any>(d.json.subscriptions || {})) {
    if (once("subscription", subscriptions, id, d)) subscriptions.set(id, { ...s, capability: d.capability });
  }
  // What the design refers to must be in it: a rule's entity, a relationship's, an enforced rule.
  const dropRule = (id: string) => () => { rules.delete(id); return `the rule ${id}`; };
  for (const r of [...rules.values()]) if (!entities.has(r.entity)) fault(`the rule ${r.id} is evaluated on ${r.entity}, which is not designed`, dropRule(r.id));
  for (const r of [...rules.values()]) for (const a of r.attributes || []) if (rules.has(r.id) && entities.has(r.entity) && !entities.get(r.entity)!.attributes?.[a]) fault(`the rule ${r.id} is unique on ${r.entity}.${a}, which is not designed`, dropRule(r.id));
  // A code rule is its Entity Class's method: one with no method would be enforced by nothing.
  for (const r of [...rules.values()]) if (rules.has(r.id) && r.kind === "code" && !r.method) fault(`the rule ${r.id} is a code rule with no method: name the Entity Class method that decides it (${r.entity}'s), or state it as a condition`, dropRule(r.id));
  // What a fault leaves out of a built entity: a field, or an operation (never one that would run without its rules).
  const built = (name: string) => entities.get(name) as any;
  const dropField = (name: string, field: string) => () => { delete built(name)?.attributes?.[field]; return `${name}.${field}`; };
  const dropOperation = (name: string, op: string) => () => {
    const e = built(name);
    for (const [t, x] of Object.entries<any>(e?.transitions ?? {})) if (t === op || x?.operation === op) { delete e.transitions[t]; delete e.operations?.[t]; }
    delete e?.operations?.[op];
    return `${name}.${op}`;
  };
  for (const d of designs) for (const [name, e] of Object.entries<any>(d.json.entities || {})) {
    if (!entities.has(name)) continue;
    for (const [rel, x] of Object.entries<any>(e.relationships || {})) if (!entities.has(x.references)) fault(`${d.file}: ${name}.${rel} references ${x.references}, which is not designed`, dropField(name, rel));
    // A transition between states the entity declares: "Planned, Active" written as one state is a state of that name,
    // never reached, so the operation is never offered.
    const states: string[] = e.states?.values ?? [];
    if (states.length) for (const t of e.states?.transitions ?? []) for (const [s, way] of [...[].concat(t.from ?? []).map((s: string) => [s, "leaves"]), [t.to, "reaches"]] as [string, string][])
      if (!states.includes(s)) fault(`${d.file}: ${name}'s transition ${t.operation} ${way} "${s}", not one of its states (${states.join(", ")}): one transition per state it leaves`, dropOperation(name, t.operation));
    // A value's name names a declared value: a name for a code the attribute doesn't have is a fault (its names go).
    for (const [attr, a] of Object.entries<any>(e.attributes || {})) {
      const unknown = Object.keys(a.valueNames ?? {}).filter((v) => !(a.values ?? []).includes(v));
      if (unknown.length) fault(`${d.file}: ${name}.${attr} names values it doesn't declare (${unknown.join(", ")}): each key of valueNames is one of its values`, () => { delete built(name)?.attributes?.[attr]?.valueNames; return `${name}.${attr}'s value names`; });
    }
    // One column, one field: a reference kept both as an attribute (codeId) and as the relationship (code) writes the
    // column twice, and every record is refused ("multiple assignments to same column").
    const byColumn = new Map<string, string[]>();
    for (const [field, a] of [...Object.entries<any>(e.attributes || {}), ...Object.entries<any>(e.relationships || {})]) if (a?.column) byColumn.set(a.column, [...(byColumn.get(a.column) ?? []), field]);
    for (const [column, fields] of byColumn) if (fields.length > 1) {
      // the relationship is kept (the Method's rule: a reference is its relationship); the attribute beside it goes
      const plain = fields.filter((f) => !(e.relationships || {})[f]);
      fault(`${d.file}: ${name} stores ${fields.join(" and ")} in the same column ${column}: keep one (a reference is its relationship, not also an attribute)`,
        () => (plain.length && plain.length < fields.length ? plain : fields).map((f) => dropField(name, f)()).join(", "));
    }
    for (const [op, o] of Object.entries<any>(e.operations || {})) for (const en of o.enforces || []) {
      const rule = rules.get(en.rule);
      if (!rule) { fault(`${d.file}: ${name}.${op} enforces ${en.rule}, which is not a designed rule`, dropOperation(name, op)); continue; }
      // A condition is about the record of the entity it is designed on; on another entity's record
      // it would test attributes that record does not have. Only a code rule's method can look from
      // another entity's record to the records the rule is about.
      if (rule.entity !== name && rule.kind !== "code") fault(`${d.file}: ${name}.${op} enforces ${en.rule}, a ${rule.kind} rule of ${rule.entity}: a condition holds on its own entity's records, so another entity's operation can enforce only a code rule (or design a rule on ${name})`, dropOperation(name, op));
    }
  }
  if (problems.length) throw new ModelError(problems);

  deriveRelationships(entities);
  const authorization = path.join(modelFolder(specsDir), "authorization.json");
  // Once the application has its Authorization, it covers every entity: one it leaves out would be
  // open to every role, so the design does not load.
  const covered = new Set(applyAuthorizationFile(entities, authorization, leaveOut ? (problem) => left.push(`${problem} [left out: that entry]`) : undefined));
  if (fs.existsSync(authorization)) {
    const uncovered = [...entities.keys()].filter((name) => !covered.has(name));
    const said = (name: string) => `${authorization}: names no grants for ${name}, which would be open to every role; regenerate the Authorization (an operation no role may run is listed with no roles)`;
    // Left out: closed to every role, never opened (no role may run any of its operations).
    if (leaveOut) for (const name of uncovered) { const e = built(name); e.authorization = Object.fromEntries(Object.keys(e.operations ?? {}).map((op) => [op, {}])); left.push(`${said(name)} [left out: every role's access to ${name}]`); }
    else if (uncovered.length) throw new ModelError(uncovered.map(said));
  }
  const roles = rolesFrom(authorization);
  return {
    entities, useCases, rules, pages, roles, capabilities: designs.map((d) => d.capability),
    features: defaults.application, realization: realizationOf(defaults.application),
    events: Object.fromEntries(events), subscriptions: Object.fromEntries(subscriptions),
    files: [...files, ...(fs.existsSync(authorization) ? [authorization] : [])],
    ...(leaveOut ? { designProblems: left } : {}),
  };
}

/** One designed entity as the engine runs it. */
function entityFrom(name: string, e: any, capability: string, rules: Map<string, RuleDefinition>, features: Record<string, unknown>): EntityDefinition {
  const attributes: Record<string, ModelField> = {};
  let key = "id";
  for (const [attr, a] of Object.entries<any>(e.attributes)) {
    const field: ModelField = { type: RUNTIME_TYPE[a.businessType] ?? "string", label: a.title, column: a.column };
    if (a.businessType === "enum") field.values = a.values;
    if (a.businessType === "enum" && a.valueNames) field.valueNames = a.valueNames;   // what people call each value
    if (a.description) field.description = a.description;
    if (a.default !== undefined) field.default = a.default;
    if (a.key === "primary") { key = attr; field.generated = true; }
    if (!a.nullable) field.required = true;
    attributes[attr] = field;
  }
  // A to-one relationship is a reference attribute, by the relationship's name.
  for (const [rel, r] of Object.entries<any>(e.relationships || {})) {
    attributes[rel] = { type: "reference", entity: r.references, label: r.title ?? r.references, column: r.column, ...(r.nullable ? {} : { required: true }), ...(r.description ? { description: r.description } : {}), ...(r.kind ? { kind: r.kind } : {}) };
  }

  const transitions = transitionsOf(e.states?.transitions || []);

  // The rules evaluated on this entity's records (the engine says how each kind is): constraints
  // and uniqueness on every change; preconditions and Entity Class rules when an operation enforces them.
  const own = [...rules.values()].filter((r) => r.entity === name);
  const entityRules: Record<string, ModelField> = Object.fromEntries(own.map((r) => [r.id, {
    kind: r.kind, title: r.title, description: r.text, message: r.message,
    ...(r.when ? { when: r.when } : {}), ...(r.forbid ? { forbid: r.forbid } : {}),
    ...(r.attributes ? { attributes: r.attributes } : {}), ...(r.method ? { method: r.method } : {}),
  }]));
  // What an operation runs of the rules it enforces (constraints and uniqueness run on every change
  // anyway), and the refusal its design gives each.
  const enforced = (o: any) => (o.enforces || []).map((x: any) => x.rule)
    .filter((id: string) => { const r = rules.get(id); return r && (r.kind === "precondition" || (r.kind === "code" && r.method)); });
  const refusals = (o: any) => Object.fromEntries((o.enforces || []).map((x: any) => [x.rule, x.refusal]));

  const operations: Record<string, ModelField> = {};
  const designed = (o: any) => ({ ...(o.title ? { title: o.title } : {}), ...(o.description ? { description: o.description } : {}), refusals: refusals(o) });
  for (const [op, o] of Object.entries<any>(e.operations)) {
    const pre = enforced(o);
    const withRules = pre.length ? { rules: pre } : {};
    if (op === "read") { operations.get = { action: "get", ...designed(o) }; operations.list = { action: "list", ...designed(o) }; }
    else if (CRUD.has(op)) operations[op] = { action: op, ...designed(o), ...withRules };
    else {
      const split = Object.keys(transitions).filter((t) => transitions[t].operation === op);
      for (const t of split) { operations[t] = { action: "transition", transition: t, ...designed(o) }; if (pre.length) transitions[t].rules = pre; }
      // Neither CRUD nor a transition: a custom operation, carried out by the Entity Class's method
      // of the same name (method/metamodel/design/entity-class.md), which the loader requires.
      if (!split.length) operations[op] = { action: "method", method: op, ...designed(o), ...withRules, ...(o.inputs ? { inputs: o.inputs } : {}) };
    }
  }
  for (const t of Object.keys(transitions)) operations[t] ??= { action: "transition", transition: t };

  const def: EntityDefinition = {
    type: "entity", name, key, attributes, operations, relationships: {}, rules: entityRules, transitions,
    title: e.title, plural: e.plural ?? `${e.title}s`, description: e.description, capability,
    // The design as written, for clients that show it (the Workbench, /meta).
    design: e,
  };
  if (e.provider) def.provider = e.provider;
  if (e.label?.length) def.display = e.label.length > 1 ? e.label : e.label[0];
  if (e.states) { def.states = { initial: e.states.initial, values: e.states.values }; def.stateAttribute = e.states.attribute; }
  // The Features it applies (the catalog's entity defaults, and its design's), and which the runtime realizes.
  def.features = features as EntityDefinition["features"];
  def.realization = realizationOf(features);
  applyFeatureContributions(def);
  return def;
}

/** One designed use case, in the form the Workbench's walkthrough reads (as use-case-markdown.ts gives it). */
function useCaseFrom(id: string, u: any, capability: string): UseCaseDefinition {
  const operations = u.operations.map((ref: string) => {
    const [entity, operation] = ref.split(".");
    return { entity, entityFile: entity.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase(), operation };
  });
  return {
    type: "use-case", id, name: u.title, title: u.title, walkthrough: true, capability,
    description: u.goal, goal: u.goal, actors: u.actors, preconditions: [], inputs: {}, input: [],
    flow: u.steps, alternatives: u.alternatives ?? [], outcome: "", operations, pages: u.pages,
    flowSteps: [], outcomes: [], branches: [], precededBy: [],
  } as unknown as UseCaseDefinition;
}

/** The application's roles, from the Authorization's `roles`. */
export function rolesFrom(file: string): Map<string, RoleDefinition> {
  const roles = new Map<string, RoleDefinition>();
  if (!fs.existsSync(file)) return roles;
  const content = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [id, r] of Object.entries<any>(content.roles || {})) roles.set(id, { id, ...r });
  return roles;
}
