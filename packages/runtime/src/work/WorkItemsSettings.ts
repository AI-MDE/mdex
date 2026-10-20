// What a capability applied work-items (and comments) with, as the design carries it on each
// contributed entity (`provider.options`), and where each concept is in the design: the entity that
// provides it (by `provider.concept`, else its name).
import type { EntityDefinition } from "../meta/model-types.ts";
import { WorkItemsConcept, ContributingFeature, type WorkItemsConceptValue } from "./WorkItemsConcept.ts";

type Rec = Record<string, unknown>;
const names = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const object = (value: unknown): Rec => (value && typeof value === "object" ? (value as Rec) : {});

export class WorkItemsSettings {
  readonly #entities: Map<string, EntityDefinition>;
  readonly #options: Rec;

  constructor(entities: Map<string, EntityDefinition>) {
    this.#entities = entities;
    const workItem = [...entities.values()].find((e) => e.provider?.feature === ContributingFeature.WorkItems && WorkItemsSettings.conceptOf(e) === WorkItemsConcept.WorkItem);
    this.#options = object(workItem?.provider?.options);
  }

  /** The concept an entity provides, if a contributing Feature provides it. */
  static conceptOf(e: EntityDefinition): string | undefined {
    return e.provider ? ((e.provider as { concept?: string }).concept ?? e.name) : undefined;
  }

  /** The entity that is this concept, or undefined when the design has none. */
  entityOf(concept: WorkItemsConceptValue): string | undefined {
    for (const e of this.#entities.values()) if (e.provider && WorkItemsSettings.conceptOf(e) === concept) return e.name;
    return undefined;
  }

  /** The entity that is this concept; a fault when the design lacks it. */
  required(concept: WorkItemsConceptValue): string {
    const name = this.entityOf(concept);
    if (!name) throw new Error(`The design has no ${concept}: compile the work-items Feature into it (method/optional-features/collaboration/work-items.md)`);
    return name;
  }

  /** The entities whose records a work item may link. */
  get aboutRecords(): string[] { return names(object(this.#options.about).records); }
  /** The kinds of design element a work item may link. */
  get aboutDesign(): string[] { return names(object(this.#options.about).design); }
  /** The deepest level, a root being 1; null: no limit. */
  get maxDepth(): number | null { const d = object(this.#options.workItems).maxDepth; return typeof d === "number" && d > 0 ? d : null; }
  /** What may be commented: the entities, and the kinds of design element. */
  get commentRecords(): string[] {
    const c = object(this.#options.comments);
    const given = c.records ? names(c.records) : [this.entityOf(WorkItemsConcept.WorkItem) ?? WorkItemsConcept.WorkItem];
    // And every entity that applies the comments Feature itself.
    const applying = [...this.#entities.values()].filter((e) => e.features?.[ContributingFeature.Comments]).map((e) => e.name);
    return [...new Set([...given, ...applying])];
  }
  get commentDesign(): string[] { return names(object(this.#options.comments).design); }
  /** Who may be assigned. */
  get assignees(): { users: boolean; roles: boolean; records: string[]; agents: string[] } {
    const a = object(this.#options.assignees);
    return { users: a.users !== false, roles: a.roles !== false, records: names(a.records), agents: names(a.agents) };
  }
}
