// The design's pages, and what each says about itself (docs/online-help.md §2): the page a route is
// (the design's `route`, its `:name` parts matching any value), and for a page its fields, its
// actions, the rules those actions enforce, and the pages it links to, by the design's titles.
import type { DesignParts, HelpAction, HelpField, HelpLink, HelpRule } from "./types.ts";

type Rec = Record<string, any>;
/** The operations that write the record, where the entity's constraints and uniqueness apply. */
const WRITES = new Set(["create", "update"]);

const titled = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
/** What an operation with no title of its own is called, by its kind: "Add a work item", "Complete the work item". */
const DEFAULT_TITLES: Record<string, (entity: string) => string> = {
  create: (e) => `Add ${/^[aeiou]/i.test(e) ? "an" : "a"} ${e}`, update: (e) => `Change the ${e}`, delete: (e) => `Delete the ${e}`, read: (e) => `Open the ${e}`,
};

export class PageCatalog {
  readonly #parts: DesignParts;
  readonly #routes: { page: string; pattern: RegExp; literal: number }[];

  constructor(parts: DesignParts) {
    this.#parts = parts;
    this.#routes = [...parts.pages].filter(([, p]) => typeof p.route === "string").map(([id, p]) => ({
      page: id,
      pattern: new RegExp(`^${String(p.route).replace(/\/+$/, "").split("/").map((s: string) => (s.startsWith(":") ? "[^/]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/")}/?$`),
      // A route with more fixed parts wins (`/cases/new` before `/cases/:id`).
      literal: String(p.route).split("/").filter((s: string) => s && !s.startsWith(":")).length,
    })).sort((a, b) => b.literal - a.literal);
  }

  page(id: string): Rec | undefined { return this.#parts.pages.get(id); }

  get pageIds(): string[] { return [...this.#parts.pages.keys()]; }

  /** The page a route is (`/cases/123` is the `case` page, at `/cases/:id`), without the query or the hash. */
  pageFor(route: string): string | undefined {
    const path = String(route).split(/[?#]/)[0] || "/";
    return this.#routes.find((r) => r.pattern.test(path))?.page;
  }

  /** The page's fields, as its entity designs them. */
  fields(id: string): HelpField[] {
    const page = this.page(id), entity = page?.entity ? this.#parts.entities.get(page.entity) : undefined;
    if (!page || !entity) return [];
    return (page.fields ?? []).map((name: string) => {
      const a = entity.attributes?.[name] ?? entity.relationships?.[name];
      if (!a) return { name, title: titled(name), required: false };
      return {
        name, title: String(a.title ?? titled(name)).trim(), required: a.nullable === false,
        ...(a.description ? { description: a.description } : {}), ...(Array.isArray(a.values) ? { values: a.values } : {}),
      };
    });
  }

  /** The page's actions, by their operations' titles. */
  actions(id: string): HelpAction[] {
    return (this.page(id)?.actions ?? []).map((action: string) => {
      const [entity, operation] = action.split(".");
      const designed = this.#parts.entities.get(entity)?.operations?.[operation];
      const entityTitle = String(this.#parts.entities.get(entity)?.title ?? titled(entity)).trim().toLowerCase();
      const own = typeof designed?.title === "string" && designed.title.trim();
      const description = typeof designed?.description === "string" && designed.description.trim();
      return { action, title: own || (DEFAULT_TITLES[operation]?.(entityTitle) ?? `${titled(operation)} the ${entityTitle}`), ...(description ? { description } : {}) };
    });
  }

  /** The rules the given actions enforce (a write's: also its entity's constraints), each once. */
  rules(actions: string[]): HelpRule[] {
    const ids = new Set<string>();
    for (const action of actions) {
      const [entity, operation] = action.split(".");
      for (const e of this.#parts.entities.get(entity)?.operations?.[operation]?.enforces ?? []) ids.add(e.rule);
      if (WRITES.has(operation)) for (const [rid, r] of this.#parts.rules) if (r.entity === entity && (r.kind === "constraint" || r.kind === "unique")) ids.add(rid);
    }
    return [...ids].map((rid) => {
      const r = this.#parts.rules.get(rid);
      return { id: rid, title: r?.title ?? titled(rid), ...(r?.text ? { statement: r.text } : {}), ...(r?.message ? { message: r.message } : {}) };
    });
  }

  /** The pages it links to, by their titles. */
  links(id: string): HelpLink[] {
    return (this.page(id)?.links ?? []).map((to: string) => {
      const p = this.page(to);
      return { page: to, title: String(p?.title ?? titled(to)).trim(), ...(p?.route ? { route: p.route } : {}) };
    });
  }
}
