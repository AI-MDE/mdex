// One thing a work item is about (work-items.md, Link): a record, a design element, a passage; each
// target once per work item. Made and removed by the work item's `link` and `unlink`.
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import { invalid, conflict } from "../engine/errors.ts";
import { ContributedEntityClass } from "./ContributedEntityClass.ts";
import { WorkItemsConcept } from "./WorkItemsConcept.ts";
import { Target } from "./Target.ts";

export class LinkClass extends ContributedEntityClass {
  static readonly concept = WorkItemsConcept.Link;

  async beforeCreate(record: Rec, ctx: Context): Promise<void> {
    const target = await this.targets.checked(record.target, { records: this.settings.aboutRecords, design: this.settings.aboutDesign, artifacts: true }, ctx, "target");
    record.target = target.toJSON();
    const others = await this.engine.readWhere(this.name, { workItem: record.workItem });
    if (others.some((l) => target.same(l.target))) throw conflict(`work item ${record.workItem} already links ${target.key}`);
    if (record.name && others.some((l) => l.name === record.name)) throw conflict(`work item ${record.workItem} already has a link named ${record.name}`);
    await super.beforeCreate(record, ctx);
  }

  async beforeUpdate(_record: Rec, _ctx: Context): Promise<void> {
    throw invalid(`A ${this.name} is not changed: unlink it and link again`);
  }
}
