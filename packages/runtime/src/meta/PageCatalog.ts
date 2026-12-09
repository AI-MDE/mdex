// The page catalog: every page of the application, and what it does, like the yellow pages (mde
// specs/design/framework/pages-by-convention.md, "The page catalog"). A link never names a page: it names an entity
// and a function (`{ entity, function, record? }`), and the catalog says which page performs it for the person's roles.
//
//   - The conventions give the framework's pages: a profile per main entity (an entity no composition makes another's
//     part): its list, view, create, edit, delete and operations, and its parts' (edited in place); a dashboard per
//     designed dashboard.
//   - The UI definition (specs/design/ui.json, runtime schema ui.schema.json) gives the rest: its `pages` of kind
//     `page` (the application's own, with what they serve and for whom) and of kind `dashboard`. A declared page is
//     preferred to a profile, a profile to a dashboard. `profiles.<Entity>.omit` leaves a profile out.
//
// Built by the runtime and served with the design's pages (GET /ui); `mde pages` writes it to
// specs/design/page-catalog.json. Plain data in, plain data out: no server, no DOM.
import type { EntityDefinition } from "./model-types.ts";

/** A function a page performs for an entity: a CRUD function or an operation by its name. */
export type CatalogServe = { entity: string; function: string; roles: string[]; via?: string };
export type CatalogEntry = {
  id: string; title: string; kind: "profile" | "dashboard" | "page"; roles: string[];
  serves: CatalogServe[];
  /** The address parameter that chooses the record (`?<record>=<id>`), when the page shows one. */
  record?: string;
  source: "convention" | "design" | "declared";
};
export type CatalogLink = { entity: string; function: string; record?: string };
type Ui = { profiles?: Record<string, { omit?: boolean }>; pages?: Record<string, { kind?: string; title?: string; roles?: string[]; serves?: { entity: string; function: string }[]; record?: string; measures?: { entity: string }[] }> };

// The runtime's operations as the catalog's functions; any other operation is its own name.
const FUNCTION_OF: Record<string, string> = { get: "view", list: "list", create: "create", update: "edit", delete: "delete" };
const PREFERENCE = { page: 0, profile: 1, dashboard: 2 };

export class PageCatalog {
  readonly entries: CatalogEntry[];

  constructor(entries: CatalogEntry[]) {
    this.entries = [...entries].sort((a, b) => PREFERENCE[a.kind] - PREFERENCE[b.kind]);
  }

  /** A profile page's id: its entity's name in kebab case (the pages' ProfilePages uses the same). */
  static profileId(entity: string): string { return entity.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase(); }
  /** A profile's record parameter: its entity's name, first letter lower case. */
  static recordParameter(entity: string): string { return entity.charAt(0).toLowerCase() + entity.slice(1); }

  /** The catalog of an application: its entities (the runtime's model) and its UI definition (UiDefinition). */
  static build(entities: Map<string, EntityDefinition>, ui: Ui = {}): PageCatalog {
    const entries: CatalogEntry[] = [];
    for (const [id, p] of Object.entries(ui.pages ?? {})) {
      if (p.kind === "dashboard") continue;
      entries.push({ id, title: p.title ?? id, kind: "page", roles: p.roles ?? [], source: "declared", ...(p.record ? { record: p.record } : {}),
        serves: (p.serves ?? []).map((s) => ({ entity: s.entity, function: s.function, roles: p.roles ?? [] })) });
    }
    const parts = new Map<string, string[]>();
    for (const [name, e] of entities) {
      for (const a of Object.values(e.attributes ?? {}) as { type?: string; entity?: string; kind?: string }[]) {
        if (a.type === "reference" && a.kind === "composition" && a.entity) parts.set(a.entity, [...(parts.get(a.entity) ?? []), name]);
      }
    }
    const isPart = new Set([...parts.values()].flat());
    for (const [name, e] of entities) {
      if (isPart.has(name) || ui.profiles?.[name]?.omit) continue;
      const serves = [...PageCatalog.#functions(name, e), ...(parts.get(name) ?? []).flatMap((part) => PageCatalog.#functions(part, entities.get(part)!, name))];
      entries.push({
        id: PageCatalog.profileId(name), title: (e as { plural?: string }).plural ?? e.title ?? name, kind: "profile",
        roles: serves.find((s) => s.entity === name && s.function === "list")?.roles ?? ["*"], serves,
        record: PageCatalog.recordParameter(name), source: "convention",
      });
    }
    for (const [id, d] of Object.entries(ui.pages ?? {})) {
      if (d?.kind !== "dashboard" || !d.measures?.length) continue;
      const roles = d.roles ?? [];
      entries.push({ id, title: d.title ?? id, kind: "dashboard", roles, source: "design",
        serves: [...new Set(d.measures.map((m) => m.entity))].filter((n) => entities.has(n)).map((entity) => ({ entity, function: "dashboard", roles })) });
    }
    return new PageCatalog(entries);
  }

  // An entity's functions, each with the roles the application's authorization gives its operation ("*": open to every role).
  static #functions(name: string, e: EntityDefinition, via?: string): CatalogServe[] {
    const grants = (e as { authorization?: Record<string, Record<string, string>> }).authorization;
    return Object.keys(e?.operations ?? {}).map((op) => ({
      entity: name, function: FUNCTION_OF[op] ?? op, roles: grants ? Object.keys(grants[op] ?? {}) : ["*"], ...(via ? { via } : {}),
    }));
  }

  /** Whether someone with these roles may use a page, or one of its functions (no roles: anyone). */
  static allows(roles: string[], who: string[]): boolean {
    return !who.length || who.includes("*") || who.some((r) => roles.includes(r));
  }

  /** The page that performs a link for these roles, and its address parameters; null when no page does. */
  resolve(link: CatalogLink, roles: string[] = []): { page: string; query: Record<string, string> } | null {
    for (const entry of this.entries) {
      const serve = entry.serves.find((s) => s.entity === link.entity && s.function === link.function);
      if (!serve || !PageCatalog.allows(roles, entry.roles) || !PageCatalog.allows(roles, serve.roles)) continue;
      // A part's record is shown in its parent's profile: the link chooses no record of the parent's.
      const query = link.record && entry.record && !serve.via ? { [entry.record]: link.record } : {};
      return { page: entry.id, query };
    }
    return null;
  }

  /** Every page a person may see, preferred first. */
  visible(roles: string[] = []): CatalogEntry[] {
    return this.entries.filter((e) => PageCatalog.allows(roles, e.roles));
  }

  toJSON() { return { type: "page-catalog", pages: this.entries }; }
}
