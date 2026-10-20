// Binds the design's contributed entities to the runtime's Entity Classes, by their `provider`
// (method/metamodel/feature.md, A Feature that contributes concepts), and gives the other entities
// what the Features ask of them: a record an open work item links is not deleted; a record's
// comments are deleted with it.
import type { EntityDefinition } from "../meta/model-types.ts";
import { EntityClass } from "../entity/EntityClass.ts";
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import type { EntityHost } from "../entity/EntityHost.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import { conflict } from "../contracts/errors.ts";
import { WorkItemClass } from "./WorkItemClass.ts";
import { WorkItemTypeClass } from "./WorkItemTypeClass.ts";
import { AssignmentClass } from "./AssignmentClass.ts";
import { AssignmentTypeClass } from "./AssignmentTypeClass.ts";
import { LinkClass } from "./LinkClass.ts";
import { CommentClass } from "./CommentClass.ts";
import { WorkItemsSettings } from "./WorkItemsSettings.ts";
import { WorkItemsConcept, WorkItemStatus } from "./WorkItemsConcept.ts";
import { Target } from "./Target.ts";
import { TargetKind } from "./TargetKind.ts";

type EntityClassType = new (host: EntityHost, entity: EntityDefinition) => EntityClass;

const BY_CONCEPT: Record<string, EntityClassType> = {
  [WorkItemsConcept.WorkItem]: WorkItemClass, [WorkItemsConcept.WorkItemType]: WorkItemTypeClass,
  [WorkItemsConcept.Assignment]: AssignmentClass, [WorkItemsConcept.AssignmentType]: AssignmentTypeClass,
  [WorkItemsConcept.Link]: LinkClass, [WorkItemsConcept.Comment]: CommentClass,
};

export class ContributedClasses {
  /** The runtime's Entity Class for a contributed entity; undefined for the application's own. */
  static classFor(e: EntityDefinition): EntityClassType | undefined {
    const concept = WorkItemsSettings.conceptOf(e);
    return concept ? BY_CONCEPT[concept] : undefined;
  }

  /**
   * Whether the application's class for a contributed entity extends the runtime's (or the same
   * class from another copy of the runtime package, which `instanceof` would not see).
   */
  static extendsProvided(given: unknown, provided: EntityClassType): boolean {
    for (let p = (given as { prototype?: object })?.prototype; p; p = Object.getPrototypeOf(p)) {
      if (p === provided.prototype || p.constructor?.name === provided.name) return true;
    }
    return false;
  }

  /** Gives the entities the Features name what the Features ask of them, once the classes are made. */
  static install(host: EntityHost): void {
    const settings = new WorkItemsSettings(host.entities);
    const link = settings.entityOf(WorkItemsConcept.Link), workItem = settings.entityOf(WorkItemsConcept.WorkItem);
    if (link && workItem) {
      for (const name of settings.aboutRecords.filter((n) => host.entities.has(n))) {
        host.entityClass(name).addHandler(LifecyclePoint.BeforeDelete, (record: Rec, ctx: Context) => ContributedClasses.#restrictLinked(host, name, link, workItem, record, ctx));
      }
    }
    const comment = settings.entityOf(WorkItemsConcept.Comment);
    if (comment) {
      for (const name of settings.commentRecords.filter((n) => host.entities.has(n) && n !== comment)) {
        host.entityClass(name).addHandler(LifecyclePoint.AfterDelete, (record: Rec, ctx: Context) => ContributedClasses.#deleteComments(host, name, comment, record, ctx));
      }
    }
  }

  /** A record an open work item links is not deleted (restrict); one kept instead (soft delete) is. */
  static async #restrictLinked(host: EntityHost, entity: string, link: string, workItem: string, record: Rec, ctx: Context) {
    if (ctx.kept) return;
    const key = host.entities.get(entity)?.key || "id";
    const target = new Target({ kind: TargetKind.Record, entity, id: String(record[key]) });
    for (const l of (await host.readAll(link)).filter((x) => target.same(x.target))) {
      const w = await host.readOne(workItem, String(l.workItem));
      if (w?.status === WorkItemStatus.Open) throw conflict(`${entity} ${record[key]} is what the open work item ${l.workItem} is about: complete or cancel it, or unlink it, first`);
    }
  }

  /** A record's comments go with it, in the same transaction (under soft delete the record is kept, and so are they). */
  static async #deleteComments(host: EntityHost, entity: string, comment: string, record: Rec, ctx: Context) {
    if (ctx.kept) return;
    const key = host.entities.get(entity)?.key || "id";
    const target = new Target({ kind: TargetKind.Record, entity, id: String(record[key]) });
    const definition = host.entities.get(comment)!;
    for (const c of (await host.readAll(comment)).filter((x) => target.same(x.about))) {
      await host.removeRecord(definition, c, ctx.derive({ entity: comment, operation: "delete", current: c }));
    }
  }
}
