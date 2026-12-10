// The application's UI definition (mde specs/design/framework/runtime-schemas.md): its specs/design/ui.json, valid
// against the runtime schema schemas/ui.schema.json, checked against the data model and access control, and with the
// dashboards of a capability design from before pages moved to ui.json (runtime 0.14.0) merged in (ui.json wins on
// the same id). Read when the runtime starts: an invalid definition stops it, every problem listed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateJson } from "./json-schema.js";
import { ModelError } from "./ModelError.ts";
import type { EntityDefinition } from "./model-types.ts";

export const UI_SCHEMA_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "schemas", "ui.schema.json");
export const UI_SCHEMA_ID = "@ai-mde/runtime/schemas/ui.schema.json";

type Page = { kind: "dashboard" | "page"; title: string; icon?: string; roles?: string[]; measures?: { entity: string; attribute?: string; by?: string; where?: Record<string, unknown> }[]; serves?: { entity: string; function: string }[]; record?: string };
export type Ui = {
  $schema: string; version?: number;
  style?: { accent?: string; density?: string };
  navigation?: Record<string, { landing?: string; menu?: string[] }>;
  profiles?: Record<string, { omit?: boolean; icon?: string; view?: "tree" | "list"; columns?: string[]; filters?: string[]; hidden?: string[]; children?: string[]; tabs?: boolean }>;
  pages?: Record<string, Page>;
  /** Pages as their designer saved them for everyone: the layout tree and the panels it changed, by page id. */
  layouts?: Record<string, { layout: unknown; panels?: unknown }>;
};

export class UiDefinition {
  /** The definition in use: replaced when the designer saves a layout (saveLayout). */
  ui: Ui;
  /** Where it was read from; none: the application has no ui.json (the conventions alone). */
  readonly file: string | null;

  constructor(ui: Ui, file: string | null) {
    this.ui = ui;
    this.file = file;
  }

  static schema(): Record<string, unknown> { return JSON.parse(fs.readFileSync(UI_SCHEMA_FILE, "utf8")); }

  /**
   * The application's UI definition: specs/design/ui.json, validated and checked, with the designed dashboards of its
   * capability designs (`designPages`) merged in. Throws a ModelError listing every problem.
   */
  static load(specsDir: string, entities: Map<string, EntityDefinition>, roles: string[] = [], designPages: Record<string, Record<string, unknown>> = {}): UiDefinition {
    const file = path.join(specsDir, "design", "ui.json");
    let ui: Ui = { $schema: UI_SCHEMA_ID };
    const exists = fs.existsSync(file);
    if (exists) {
      try { ui = JSON.parse(fs.readFileSync(file, "utf8")); }
      catch (e) { throw new ModelError([`${file}: ${(e as Error).message}`]); }
      const problems = validateJson(ui, UiDefinition.schema()).map((p) => `${file}: ${p || "(the definition)"}`);
      if (problems.length) throw new ModelError(problems);
    }
    // The dashboards a capability design kept before pages moved here.
    const pages: Record<string, Page> = {};
    for (const [id, d] of Object.entries(designPages)) {
      if (d?.kind === "dashboard" && Array.isArray(d.measures) && d.measures.length) {
        pages[id] = { kind: "dashboard", title: String(d.title ?? id), ...(Array.isArray(d.roles) ? { roles: d.roles as string[] } : {}), measures: d.measures as Page["measures"] };
      }
    }
    const merged = new UiDefinition({ ...ui, pages: { ...pages, ...(ui.pages ?? {}) } }, exists ? file : null);
    const problems = merged.problems(entities, roles);
    if (problems.length) throw new ModelError(problems.map((p) => `${file}: ${p}`));
    return merged;
  }

  /** What the schema cannot say: names of the data model, the access control and its own pages. */
  problems(entities: Map<string, EntityDefinition>, roles: string[]): string[] {
    const out: string[] = [];
    const pages = new Set([...Object.keys(this.ui.pages ?? {}), ...[...entities.keys()].map(UiDefinition.profileId)]);
    const attr = (entity: string, f: string) => !!entities.get(entity)?.attributes?.[f];
    const knownRole = (r: string) => !roles.length || roles.includes(r);
    for (const [role, nav] of Object.entries(this.ui.navigation ?? {})) {
      if (!knownRole(role)) out.push(`navigation.${role}: no such role in the access control`);
      for (const p of [nav.landing, ...(nav.menu ?? [])].filter(Boolean) as string[]) if (!pages.has(p)) out.push(`navigation.${role}: no page ${p}`);
    }
    for (const [entity, o] of Object.entries(this.ui.profiles ?? {})) {
      const e = entities.get(entity);
      if (!e) { out.push(`profiles.${entity}: no such entity in the data model`); continue; }
      for (const f of [...(o.columns ?? []), ...(o.filters ?? []), ...(o.hidden ?? [])]) if (!attr(entity, f)) out.push(`profiles.${entity}: ${entity} has no ${f}`);
      for (const c of o.children ?? []) if (!e.relationships?.[c]) out.push(`profiles.${entity}: ${entity} has no children ${c}`);
    }
    for (const id of Object.keys(this.ui.layouts ?? {})) if (!pages.has(id)) out.push(`layouts.${id}: no page ${id}`);
    for (const [id, p] of Object.entries(this.ui.pages ?? {})) {
      for (const r of p.roles ?? []) if (!knownRole(r)) out.push(`pages.${id}: no role ${r} in the access control`);
      for (const m of p.measures ?? []) {
        if (!entities.has(m.entity)) { out.push(`pages.${id}: no entity ${m.entity}`); continue; }
        for (const f of [m.attribute, m.by, ...Object.keys(m.where ?? {})].filter(Boolean) as string[]) if (!attr(m.entity, f)) out.push(`pages.${id}: ${m.entity} has no ${f}`);
      }
      for (const s of p.serves ?? []) if (!entities.has(s.entity)) out.push(`pages.${id}: serves ${s.entity}, which is not in the data model`);
    }
    return out;
  }

  /**
   * A page as its designer saved it for everyone (ui.json's `layouts`), or removed (`entry` null: back to the page the
   * conventions give). The definition with it is checked as at start, against the schema and the model; a definition
   * that would not load is refused with its problems, and nothing is written. Otherwise ui.json is written (created if
   * there is none), at once, and this definition is the new one. Returns the problems; none: [].
   */
  saveLayout(pageId: string, entry: { layout: unknown; panels?: unknown } | null, specsDir: string, entities: Map<string, EntityDefinition>, roles: string[]): string[] {
    const layouts = { ...(this.ui.layouts ?? {}) };
    if (entry) layouts[pageId] = { layout: entry.layout, ...(entry.panels ? { panels: entry.panels } : {}) };
    else delete layouts[pageId];
    // What ui.json holds: as written, without the dashboards merged in from a capability design.
    const file = path.join(specsDir, "design", "ui.json");
    const written: Ui = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { $schema: UI_SCHEMA_ID };
    const next: Ui = { ...written, layouts };
    if (!Object.keys(layouts).length) delete next.layouts;
    const problems = [
      ...validateJson(next, UiDefinition.schema()).map((p) => p || "(the definition)"),
      ...new UiDefinition({ ...next, pages: { ...(this.ui.pages ?? {}), ...(next.pages ?? {}) } }, file).problems(entities, roles),
    ];
    if (problems.length) return problems;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2) + "\n");
    fs.renameSync(`${file}.tmp`, file);
    this.ui = { ...this.ui, layouts };
    if (!Object.keys(layouts).length) delete this.ui.layouts;
    return [];
  }

  /** A profile page's id: its entity's name in kebab case (as PageCatalog and the pages name it). */
  static profileId(entity: string): string { return entity.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase(); }

  toJSON(): Ui { return this.ui; }
}
