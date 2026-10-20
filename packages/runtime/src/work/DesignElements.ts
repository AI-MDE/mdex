// The design elements a target may name, as the loaded model has them (case-work.md §3): an entity
// (`ProjectAssignment`), an attribute (`Employee.email`), an operation (`Employee.assignSkill`), a
// rule (`assignment-commitment`), a use case (by id), a capability; each with its title.
import type { EntityMap } from "../meta/model-types.ts";

export class DesignElements {
  readonly #entities: EntityMap;
  readonly #useCases: Map<string, { id?: string; title?: string }>;

  constructor(entities: EntityMap, useCases: Map<string, unknown> = new Map()) {
    this.#entities = entities;
    this.#useCases = useCases as Map<string, { id?: string; title?: string }>;
  }

  /** The element's title, when the model has it; undefined when it does not. Kinds the model does not hold (a page, a role) are not checked: null. */
  titleOf(kind: string, id: string): string | undefined | null {
    switch (kind) {
      case "entity": return this.#entities.get(id)?.title ?? (this.#entities.has(id) ? id : undefined);
      case "attribute": { const [e, a] = id.split("."); return this.#entities.get(e)?.attributes?.[a]?.label ?? (this.#entities.get(e)?.attributes?.[a] ? id : undefined); }
      case "operation": { const [e, o] = id.split("."); return this.#entities.get(e)?.operations?.[o] ? id : undefined; }
      case "rule": { for (const e of this.#entities.values()) if (e.rules?.[id]) return (e.rules[id].title as string) ?? id; return undefined; }
      case "use-case": { for (const u of this.#useCases.values()) if (u.id === id) return u.title ?? id; return undefined; }
      case "capability": return [...this.#entities.values()].some((e) => e.capability === id) ? id : undefined;
      default: return null;
    }
  }
}
