// An entry of one of the Feature's lists (a work item type, an assignment type): its code is its
// key and never changes; an administrator adds, edits and deactivates entries; an entry is never
// deleted, so the work of it keeps it.
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import { conflict } from "../engine/errors.ts";
import { ContributedEntityClass } from "./ContributedEntityClass.ts";

export class ListEntryClass extends ContributedEntityClass {
  async beforeCreate(record: Rec, ctx: Context): Promise<void> {
    record.active ??= true;
    await super.beforeCreate(record, ctx);
  }

  async beforeDelete(_record: Rec, _ctx: Context): Promise<void> {
    throw conflict(`A ${this.name} is not deleted: deactivate it, and the work of it keeps it`);
  }

  /** No longer chosen for new work; the work already of it keeps it. */
  async deactivate(current: Rec, ctx: Context): Promise<Rec> {
    if (current.active === false) return current;
    const record = { ...current, active: false };
    await this.write(record, ctx.derive({ current }), "update");
    return record;
  }
}
