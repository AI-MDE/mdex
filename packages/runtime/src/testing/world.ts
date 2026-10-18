// What a scenario runs against: the application's model, an engine over a store of its own (empty
// at the start of each scenario), and the runtime's HTTP API in front of it. Seeded records are made
// as the system; actions go through the API as the role the step names, so authorization and the
// refusals are the ones the application's pages get.
import type { ApplicationModel } from "../meta/ApplicationModel.ts";
import type { Store } from "../store/Store.ts";
import { SYSTEM } from "../engine/Caller.ts";
import { designOperation, type Performed } from "./coverage.ts";

type Rec = Record<string, unknown>;
type Engine = { create(name: string, data: Rec, caller?: unknown): Promise<Rec>; businessLabel(name: string, record: Rec): Promise<string> };
type Response = { status: number; body: any };
/** A browser scenario's state (@e2e): the page, where the application is, and who is signed in. */
export type Ui = { page: any; origin: string; basePath: string; signedInAs: string | null; pagesUsed: Set<string> };

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export class World {
  readonly model: ApplicationModel;
  readonly engine: Engine;
  readonly store: Store;
  readonly base: string;
  private response: Response | null = null;
  /** Every API call made during the scenario (by a step, or by the page), as the design's operation it performed and how it ended. */
  readonly performed: Performed[] = [];
  private lastChange: Response | null = null;
  ui?: Ui;
  constructor(model: ApplicationModel, engine: Engine, store: Store, base: string) {
    this.model = model; this.engine = engine; this.store = store; this.base = base;
  }

  /** The entity a step names: its name, its title, or its plural, whatever the spacing and case. */
  entity(named: string): string {
    const wanted = squash(named);
    for (const [name, e] of this.model.entities) {
      const forms = [name, e.title, e.plural, `${name}s`, `${e.title ?? ""}s`].filter(Boolean).map((f) => squash(String(f)));
      if (forms.includes(wanted)) return name;
    }
    throw new Error(`no entity is called "${named}"`);
  }

  /** A role's id: its id, or its title. */
  role(named: string): string {
    const wanted = squash(named);
    for (const [id, r] of this.model.roles) if (squash(id) === wanted || squash(r.title || "") === wanted) return id;
    return named;
  }

  /** The attribute a column names: by its name or its title. */
  attributeOf(entity: string, column: string): string {
    const attributes = this.model.entities.get(entity)!.attributes || {};
    const name = Object.keys(attributes).find((a) => squash(a) === squash(column) || squash(String(attributes[a].label ?? "")) === squash(column));
    if (!name) throw new Error(`${entity} has no attribute "${column}"`);
    return name;
  }
  /** The title a column's attribute is shown with (its label on a page). */
  attributeTitle(entity: string, column: string): string {
    const name = this.attributeOf(entity, column);
    return String(this.model.entities.get(entity)!.attributes![name].label ?? name);
  }

  /** A row's values by attribute: columns by name or title; a reference by its record's label or id; numbers and booleans as such. */
  async values(entity: string, row: Rec): Promise<Rec> {
    const attributes = this.model.entities.get(entity)!.attributes || {};
    const out: Rec = {};
    for (const [column, raw] of Object.entries(row)) {
      const name = this.attributeOf(entity, column);
      const spec = attributes[name];
      const text = String(raw ?? "");
      if (text === "") continue;
      out[name] = spec.type === "reference" ? await this.idOf(spec.entity, text)
        : spec.type === "number" ? Number(text)
        : spec.type === "boolean" ? /^(true|yes)$/i.test(text)
        : text;
    }
    return out;
  }

  /** A record by its label (its display attributes) or its id. */
  async find(entity: string, label: string): Promise<Rec> {
    const key = this.model.entities.get(entity)!.key || "id";
    for (const record of await this.store.all(entity)) {
      if (String(record[key]) === label || (await this.engine.businessLabel(entity, record)) === label) return record;
    }
    throw new Error(`no ${entity} "${label}"`);
  }
  async idOf(entity: string, label: string) {
    const key = this.model.entities.get(entity)!.key || "id";
    return String((await this.find(entity, label))[key]);
  }

  /** Creates a record as the system, before the action: what the scenario starts from. */
  async seed(entity: string, row: Rec) {
    await this.engine.create(entity, await this.values(entity, row), SYSTEM);
  }

  /** An action through the API, as a role. */
  async call(role: string, method: string, path: string, body?: unknown) {
    const r = await fetch(this.base + path, {
      method,
      headers: { "x-role": this.role(role), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    this.response = { status: r.status, body: text ? JSON.parse(text) : null };
  }

  /** An API call the runtime answered during the scenario, from a step or from the page (the runner records each). */
  record(method: string, path: string, status: number, body: any) {
    const [, root, entity, segment] = path.split("?")[0].split("/");
    if (root !== "api" || !entity || !this.model.entities.has(entity)) return;
    this.performed.push({ entity, operation: designOperation(this.model, entity, method, method === "POST" ? segment : undefined), status, ...(body?.rule ? { rule: body.rule } : {}) });
    if (method !== "GET") this.lastChange = { status, body };
  }

  /** The outcome a Then step checks: the step's own call, or, in a browser, the last change the page asked for. */
  last(): Response {
    const outcome = this.response ?? this.lastChange;
    if (!outcome) throw new Error("no action yet: a When step comes before this Then");
    return outcome;
  }
}
