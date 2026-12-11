// The UI definition's files (mde specs/design/framework/runtime-schemas.md): specs/design/ui.json, the application's
// style and its navigation per role, and one file per page in specs/design/pages/<page id>.json (ui.schema.json's
// `$defs/pageFile`), only for a page the conventions don't give as it is: a profile page's overrides (with its entity),
// a dashboard or a page of the application's own, and the layout its designer saved for everyone. Read and validated
// here, each against its schema, and composed into the one definition the runtime serves at /meta/ui (`Ui`: style,
// navigation, profiles, pages, layouts); one page's file written back (the designer). `split` turns that definition
// into the files, for an application whose ui.json still held every page.
import fs from "node:fs";
import path from "node:path";
import { validateJson } from "./json-schema.js";
import type { Ui } from "./UiDefinition.ts";

export const UI_SCHEMA_ID = "@omnibuilder/runtime/schemas/ui.schema.json";
export const PAGE_SCHEMA_ID = `${UI_SCHEMA_ID}#/$defs/pageFile`;

/** One page's file, as written. */
export type PageFile = {
  $schema: string; $comment?: string;
  entity?: string; profile?: NonNullable<Ui["profiles"]>[string];
  page?: NonNullable<Ui["pages"]>[string];
  layout?: unknown; panels?: unknown;
};

/** The files as read: ui.json (or none), each page's file by its id, and every problem with any of them. */
export type UiFilesRead = { ui: Ui; uiExists: boolean; pages: Map<string, PageFile>; problems: string[] };

export class UiFiles {
  readonly designDir: string;

  constructor(specsDir: string) {
    this.designDir = path.join(specsDir, "design");
  }

  get uiFile(): string { return path.join(this.designDir, "ui.json"); }
  get pagesDir(): string { return path.join(this.designDir, "pages"); }
  pageFile(id: string): string { return path.join(this.pagesDir, `${id}.json`); }

  /** ui.json and every page's file, each read and validated against its schema; a file that isn't valid is left out, its problems listed. */
  read(schema: Record<string, unknown>): UiFilesRead {
    const problems: string[] = [];
    let ui: Ui = { $schema: UI_SCHEMA_ID };
    const uiExists = fs.existsSync(this.uiFile);
    if (uiExists) {
      const parsed = UiFiles.#json(this.uiFile, problems);
      if (parsed) {
        const found = validateJson(parsed, schema).map((p: string) => `${this.uiFile}: ${p || "(the definition)"}`);
        if (found.length) problems.push(...found); else ui = parsed as Ui;
      }
    }
    const pages = new Map<string, PageFile>();
    const pageSchema = UiFiles.pageSchema(schema);
    for (const name of this.#pageNames()) {
      const file = path.join(this.pagesDir, name), id = name.replace(/\.json$/, "");
      if (!/^[a-z][a-z0-9-]*$/.test(id)) { problems.push(`${file}: a page's file is named by its id: lowercase letters, digits and hyphens`); continue; }
      const parsed = UiFiles.#json(file, problems);
      if (!parsed) continue;
      const found = validateJson(parsed, pageSchema).map((p: string) => `${file}: ${p || "(the page)"}`);
      if (found.length) { problems.push(...found); continue; }
      const page = parsed as PageFile;
      if (page.profile && !page.entity) problems.push(`${file}: a profile's overrides name their entity (\`entity\`)`);
      if (page.entity && page.page) problems.push(`${file}: a page is a profile (\`entity\`) or a page of its own (\`page\`), not both`);
      pages.set(id, page);
    }
    return { ui, uiExists, pages, problems };
  }

  /** What changes when any of the files does (one added, removed or edited): compared to know when to read them again. */
  stamp(): string {
    const at = (f: string) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
    return [`ui:${at(this.uiFile)}`, ...this.#pageNames().map((n) => `${n}:${at(path.join(this.pagesDir, n))}`)].join("|");
  }

  /** Writes one page's file; a page with nothing left to say (only its $schema) has its file removed. */
  writePage(id: string, page: PageFile): void {
    const file = this.pageFile(id);
    const said = Object.keys(page).filter((k) => k !== "$schema" && k !== "$comment" && (page as Record<string, unknown>)[k] !== undefined);
    if (!said.length) { fs.rmSync(file, { force: true }); return; }
    fs.mkdirSync(this.pagesDir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(page, null, 2)}\n`);
  }

  /** The page file schema: ui.schema.json's `$defs/pageFile`, with its definitions to resolve against. */
  static pageSchema(schema: Record<string, unknown>): Record<string, unknown> {
    const defs = schema.$defs as Record<string, Record<string, unknown>>;
    return { $defs: defs, ...defs.pageFile };
  }

  /** The one definition the runtime serves, from ui.json and the pages' files: a profile's id is its entity's (profileId). */
  static compose(ui: Ui, pages: Map<string, PageFile>, profileId: (entity: string) => string): { ui: Ui; problems: string[] } {
    const problems: string[] = [];
    const profiles: NonNullable<Ui["profiles"]> = {}, own: NonNullable<Ui["pages"]> = {}, layouts: NonNullable<Ui["layouts"]> = {};
    for (const [id, p] of pages) {
      if (p.entity) {
        if (profileId(p.entity) !== id) problems.push(`pages/${id}.json: the profile page of ${p.entity} is pages/${profileId(p.entity)}.json`);
        profiles[p.entity] = p.profile ?? {};
      }
      if (p.page) own[id] = p.page;
      if (p.layout) layouts[id] = { layout: p.layout, ...(p.panels ? { panels: p.panels } : {}) };
    }
    const composed: Ui = { $schema: ui.$schema ?? UI_SCHEMA_ID, ...(ui.version !== undefined ? { version: ui.version } : {}),
      ...(ui.style ? { style: ui.style } : {}), ...(ui.navigation ? { navigation: ui.navigation } : {}),
      ...(Object.keys(profiles).length ? { profiles } : {}), ...(Object.keys(own).length ? { pages: own } : {}),
      ...(Object.keys(layouts).length ? { layouts } : {}) };
    return { ui: composed, problems };
  }

  /** A definition as it was once kept in one ui.json, as its files: ui.json's own part, and a file for each page it said anything about. */
  static split(ui: Ui & Record<string, unknown>, profileId: (entity: string) => string): { ui: Ui; pages: Map<string, PageFile> } {
    const pages = new Map<string, PageFile>();
    const at = (id: string) => pages.get(id) ?? pages.set(id, { $schema: PAGE_SCHEMA_ID }).get(id)!;
    for (const [entity, profile] of Object.entries(ui.profiles ?? {})) Object.assign(at(profileId(entity)), { entity, ...(Object.keys(profile ?? {}).length ? { profile } : {}) });
    for (const [id, page] of Object.entries(ui.pages ?? {})) at(id).page = page;
    for (const [id, saved] of Object.entries(ui.layouts ?? {})) Object.assign(at(id), { layout: saved.layout, ...(saved.panels ? { panels: saved.panels } : {}) });
    const own: Ui = { $schema: UI_SCHEMA_ID, ...(ui.version !== undefined ? { version: ui.version } : {}), ...(ui.style ? { style: ui.style } : {}), ...(ui.navigation ? { navigation: ui.navigation } : {}) };
    return { ui: own, pages };
  }

  #pageNames(): string[] {
    try { return fs.readdirSync(this.pagesDir).filter((n) => n.endsWith(".json")).sort(); } catch { return []; }
  }

  static #json(file: string, problems: string[]): unknown {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (e) { problems.push(`${file}: ${(e as Error).message}`); return null; }
  }
}
