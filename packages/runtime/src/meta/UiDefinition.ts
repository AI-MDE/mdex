// The application's UI definition (mde specs/design/framework/runtime-schemas.md): its specs/design/ui.json (style,
// navigation) and one file per page in specs/design/pages/ (UiFiles.ts), each valid against the runtime schema
// schemas/ui.schema.json, composed into one definition, checked against the data model and access control, and with the
// dashboards of a capability design from before pages moved out of it (runtime 0.14.0) merged in (a page's file wins on
// the same id). Read when the runtime starts (an invalid definition stops it, every problem listed), and again when a
// file changes (refresh).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateJson } from "./json-schema.js";
import { ModelError, OnModelError } from "./ModelError.ts";
import type { EntityDefinition } from "./model-types.ts";
import { UiFiles, UI_SCHEMA_ID, PAGE_SCHEMA_ID, type PageFile } from "./UiFiles.ts";

export const UI_SCHEMA_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "schemas", "ui.schema.json");
export { UI_SCHEMA_ID, PAGE_SCHEMA_ID };

type Page = { kind: "dashboard" | "page"; title: string; icon?: string; roles?: string[]; measures?: { entity: string; attribute?: string; by?: string; where?: Record<string, unknown> }[]; serves?: { entity: string; function: string }[]; record?: string };
export type Ui = {
  $schema: string; version?: number;
  style?: { accent?: string; density?: string };
  navigation?: Record<string, { landing?: string; menu?: string[] }>;
  profiles?: Record<string, { omit?: boolean; icon?: string; view?: "tree" | "list"; columns?: string[]; filters?: string[]; hidden?: string[]; children?: string[]; tabs?: boolean; sequence?: string }>;
  pages?: Record<string, Page>;
  /** Pages as their designer saved them for everyone: the layout tree and the panels it changed, by page id. */
  layouts?: Record<string, { layout: unknown; panels?: unknown }>;
};

export class UiDefinition {
  /** The definition in use: replaced when the designer saves a layout (saveLayout). */
  ui: Ui;
  /** Where it was read from; none: the application has no ui.json (the conventions alone). */
  readonly file: string | null;
  /** What it was loaded from, to load it again when ui.json changes on disk (refresh). */
  #source: { specsDir: string; entities: Map<string, EntityDefinition>; roles: string[]; designPages: Record<string, Record<string, unknown>>; onModelError: OnModelError } | null = null;
  /** The files' stamp when they were last read (UiFiles.stamp). */
  #stamp = "";

  constructor(ui: Ui, file: string | null) {
    this.ui = ui;
    this.file = file;
  }

  static schema(): Record<string, unknown> { return JSON.parse(fs.readFileSync(UI_SCHEMA_FILE, "utf8")); }

  /**
   * The application's UI definition: specs/design/ui.json, validated and checked, with the designed dashboards of its
   * capability designs (`designPages`) merged in. Throws a ModelError listing every problem.
   */
  static load(specsDir: string, entities: Map<string, EntityDefinition>, roles: string[] = [], designPages: Record<string, Record<string, unknown>> = {}, { onModelError = OnModelError.Stop }: { onModelError?: OnModelError } = {}): UiDefinition {
    const files = new UiFiles(specsDir);
    const read = files.read(UiDefinition.schema());
    // OnModelError.LeaveOut (the runtime's start, but in production): a faulty part is left out and reported, the rest
    // is used.
    // A page file that fails is already skipped by the read, an invalid ui.json read as none (the framework's menus).
    const left: string[] = [], leaveOut = onModelError === OnModelError.LeaveOut;
    if (read.problems.length) { if (!leaveOut) throw new ModelError(read.problems); left.push(...read.problems.map((p) => `${p} [left out: that file]`)); }
    const composed = UiFiles.compose(read.ui, read.pages, UiDefinition.profileId);
    if (composed.problems.length) { const said = composed.problems.map((p) => `${files.designDir}${path.sep}${p}`); if (!leaveOut) throw new ModelError(said); left.push(...said); }
    // The dashboards a capability design kept before pages moved here.
    const pages: Record<string, Page> = {};
    for (const [id, d] of Object.entries(designPages)) {
      if (d?.kind === "dashboard" && Array.isArray(d.measures) && d.measures.length) {
        pages[id] = { kind: "dashboard", title: String(d.title ?? id), ...(Array.isArray(d.roles) ? { roles: d.roles as string[] } : {}), measures: d.measures as Page["measures"] };
      }
    }
    const ui = composed.ui;
    const merged = new UiDefinition({ ...ui, pages: { ...pages, ...(ui.pages ?? {}) } }, read.uiExists ? files.uiFile : null);
    if (!Object.keys(merged.ui.pages ?? {}).length) delete merged.ui.pages;
    const problems = merged.problems(entities, roles);
    if (problems.length && !leaveOut) throw new ModelError(problems.map((p) => `${files.designDir}: ${p}`));
    if (problems.length) { merged.#withoutFaults(entities, roles); left.push(...problems.map((p) => `${files.designDir}: ${p} [left out]`)); }
    merged.designProblems = left;
    merged.#source = { specsDir, entities, roles, designPages, onModelError };
    merged.#stamp = files.stamp();
    return merged;
  }

  /**
   * ui.json read again when it changed on disk since (an agent or a person edited the design while the application runs),
   * checked as at start: the new definition is used when it loads, else the one in use stays, and its problems are
   * returned (once per change). Asked for before each answer about the UI, so a change shows on the next page load.
   */
  refresh(): string[] {
    if (!this.#source) return [];
    const { specsDir, entities, roles, designPages, onModelError } = this.#source;
    const stamp = new UiFiles(specsDir).stamp();
    if (stamp === this.#stamp) return [];
    this.#stamp = stamp;
    try { const next = UiDefinition.load(specsDir, entities, roles, designPages, { onModelError }); this.ui = next.ui; this.designProblems = next.designProblems; return next.designProblems; }
    catch (error) { return error instanceof ModelError ? error.problems : [String((error as Error)?.message ?? error)]; }
  }


  /** Loaded with OnModelError.LeaveOut: the faults found, each with what it left out (none when loaded strictly, or when there are none). */
  designProblems: string[] = [];

  /** Leaves out what problems() finds, and nothing else: the item a problem names (a menu entry, a profile's field, a measure). */
  #withoutFaults(entities: Map<string, EntityDefinition>, roles: string[]): void {
    const pages = new Set([...Object.keys(this.ui.pages ?? {}), ...[...entities.keys()].map(UiDefinition.profileId)]);
    const attr = (entity: string, f: string) => !!entities.get(entity)?.attributes?.[f];
    const knownRole = (r: string) => !roles.length || roles.includes(r);
    for (const [role, nav] of Object.entries(this.ui.navigation ?? {})) {
      if (!knownRole(role)) { delete this.ui.navigation![role]; continue; }
      if (nav.landing && !pages.has(nav.landing)) delete nav.landing;
      if (nav.menu) nav.menu = nav.menu.filter((p) => pages.has(p));
    }
    for (const [entity, o] of Object.entries(this.ui.profiles ?? {})) {
      const e = entities.get(entity);
      if (!e) { delete this.ui.profiles![entity]; continue; }
      for (const k of ["columns", "filters", "hidden"] as const) if (o[k]) o[k] = o[k]!.filter((f) => attr(entity, f));
      if (o.children) o.children = o.children.filter((c) => !!e.relationships?.[c]);
      if (o.sequence && !attr(entity, o.sequence)) delete o.sequence;
    }
    for (const id of Object.keys(this.ui.layouts ?? {})) if (!pages.has(id)) delete this.ui.layouts![id];
    for (const p of Object.values(this.ui.pages ?? {})) {
      if (p.roles) p.roles = p.roles.filter(knownRole);
      if (p.measures) p.measures = p.measures.filter((m) => entities.has(m.entity) && [m.attribute, m.by, ...Object.keys(m.where ?? {})].filter(Boolean).every((f) => attr(m.entity, f as string)));
      if (p.serves) p.serves = p.serves.filter((x) => entities.has(x.entity));
    }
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
      if (o.sequence && !attr(entity, o.sequence)) out.push(`profiles.${entity}: ${entity} has no ${o.sequence} to keep its sequence`);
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
    const files = new UiFiles(specsDir);
    const read = files.read(UiDefinition.schema());
    if (read.problems.length) return read.problems;
    // The page's own file, as written, with its layout set or removed; the others as they are.
    const page: PageFile = { ...(read.pages.get(pageId) ?? { $schema: PAGE_SCHEMA_ID }) };
    delete page.layout; delete page.panels;
    if (entry) Object.assign(page, { layout: entry.layout, ...(entry.panels ? { panels: entry.panels } : {}) });
    const pages = new Map(read.pages); pages.set(pageId, page);
    const problems = [
      ...validateJson(page, UiFiles.pageSchema(UiDefinition.schema())).map((p: string) => `pages/${pageId}.json: ${p || "(the page)"}`),
    ];
    const composed = UiFiles.compose(read.ui, pages, UiDefinition.profileId);
    problems.push(...composed.problems);
    const designed = Object.fromEntries(Object.entries(this.ui.pages ?? {}).filter(([id]) => !read.pages.get(id)?.page));
    problems.push(...new UiDefinition({ ...composed.ui, pages: { ...designed, ...(composed.ui.pages ?? {}) } }, files.uiFile).problems(entities, roles));
    if (problems.length) return problems;
    files.writePage(pageId, page);
    const layouts = { ...(this.ui.layouts ?? {}) };
    if (entry) layouts[pageId] = { layout: entry.layout, ...(entry.panels ? { panels: entry.panels } : {}) };
    else delete layouts[pageId];
    this.ui = { ...this.ui, layouts };
    if (!Object.keys(layouts).length) delete this.ui.layouts;
    this.#stamp = files.stamp();
    return [];
  }

  /** A profile page's id: its entity's name in kebab case (as PageCatalog and the pages name it). */
  static profileId(entity: string): string { return entity.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase(); }

  toJSON(): Ui { return this.ui; }
}
