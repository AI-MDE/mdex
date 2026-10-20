// The base of the runtime's Entity Classes for the concepts a Feature contributes (work-items,
// comments): what they share. The application's own class for such an entity extends the runtime's
// (WorkItemClass, …), adding its rules, and calls `super` in each hook it overrides.
import { EntityClass } from "../entity/EntityClass.ts";
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import type { EntityHost } from "../entity/EntityHost.ts";
import type { EntityDefinition } from "../meta/model-types.ts";
import { invalid } from "../engine/errors.ts";
import { WorkItemsSettings } from "./WorkItemsSettings.ts";
import { TargetCheck } from "./TargetCheck.ts";
import type { WorkItemsConceptValue } from "./WorkItemsConcept.ts";

export class ContributedEntityClass extends EntityClass {
  readonly settings: WorkItemsSettings;
  readonly targets: TargetCheck;

  constructor(engine: EntityHost, entity: EntityDefinition) {
    super(engine, entity);
    this.settings = new WorkItemsSettings(engine.entities);
    this.targets = new TargetCheck(engine);
  }

  /** Now, as stored. */
  now(): string { return new Date().toISOString(); }

  /** The entity of another concept of the Feature (WorkItem's Link), as the design names it. */
  entityOf(concept: WorkItemsConceptValue): string { return this.settings.required(concept); }

  /**
   * Carries out an operation of another of the Feature's concepts as part of this one, which was
   * authorized (a work item's `link` makes its Link): through that concept's Entity Class, with its
   * hooks and checks, in this transaction, and not authorized again as an operation of its own.
   */
  async carryOut<T>(concept: WorkItemsConceptValue, operation: (entityClass: EntityClass, ctx: Context) => Promise<T>, ctx: Context, change: { operation: string; input?: Rec; current?: Rec }): Promise<T> {
    const name = this.entityOf(concept);
    return operation(this.engine.entityClass(name), ctx.derive({ entity: name, operation: change.operation, input: change.input ?? {}, current: change.current }));
  }

  /** Refuses an update that changes what only the Feature's own operations change. */
  refuseChanged(current: Rec, record: Rec, attributes: string[], by: string) {
    for (const a of attributes) {
      if (JSON.stringify(current[a] ?? null) !== JSON.stringify(record[a] ?? null)) throw invalid(`${a} is changed only by ${by}`);
    }
  }

  /** An active entry of a list (a work item type, an assignment type), by its code; refused otherwise. */
  async activeEntry(concept: WorkItemsConceptValue, code: unknown, what: string): Promise<Rec> {
    const entry = code == null || code === "" ? undefined : await this.engine.readOne(this.entityOf(concept), String(code));
    if (!entry) throw invalid(`${what} ${code ?? "(none)"} is not in the list`);
    if (entry.active === false) throw invalid(`${what} ${code} is no longer in use`);
    return entry;
  }
}
