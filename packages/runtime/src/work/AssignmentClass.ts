// One assignee involved in a work item, as an assignment type (work-items.md, Assignment): a user, a
// role, a record the application names, or an agent. An assignment ends (`unassign`); it is never
// changed or deleted, so who was involved, and when, stays known.
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import { invalid, conflict } from "../engine/errors.ts";
import { ContributedEntityClass } from "./ContributedEntityClass.ts";
import { WorkItemsConcept, WorkItemStatus } from "./WorkItemsConcept.ts";
import { Target } from "./Target.ts";
import { TargetKind } from "./TargetKind.ts";

export class AssignmentClass extends ContributedEntityClass {
  static readonly concept = WorkItemsConcept.Assignment;

  /** Assigns `assignee` to `workItem` as `type`: the work item open, the type active, the assignee of a kind the application allows. */
  async assign(_none: Rec | undefined, ctx: Context): Promise<Rec> {
    return this.create(ctx.input, ctx);
  }

  async beforeCreate(record: Rec, ctx: Context): Promise<void> {
    const workItem = await this.engine.readOne(this.entityOf(WorkItemsConcept.WorkItem), String(record.workItem ?? ""));
    if (!workItem) throw invalid(`workItem ${record.workItem ?? "(none)"} not found`);
    if (workItem.status !== WorkItemStatus.Open) throw invalid(`work item ${record.workItem} is ${workItem.status}: only open work is assigned`);
    await this.activeEntry(WorkItemsConcept.AssignmentType, record.type, "The assignment type");
    record.assignee = (await this.#assignee(record.assignee, ctx)).toJSON();
    record.active = true;
    record.assignedBy = ctx.principal.id;
    record.assignedAt = this.now();
    record.endedAt = null;
    await super.beforeCreate(record, ctx);
  }

  /** Ends it: it is kept, inactive, with when it ended. */
  async unassign(current: Rec, ctx: Context): Promise<Rec> {
    if (current.active === false) throw invalid(`${this.name} ${current[this.key]} has already ended`);
    const record = { ...current, active: false, endedAt: this.now() };
    await this.write(record, ctx.derive({ current }), "update");
    return record;
  }

  async beforeUpdate(_record: Rec, _ctx: Context): Promise<void> {
    throw conflict(`A ${this.name} is not changed: end it (unassign) and assign again`);
  }

  async beforeDelete(_record: Rec, _ctx: Context): Promise<void> {
    throw conflict(`A ${this.name} is not deleted: end it (unassign)`);
  }

  async #assignee(value: unknown, ctx: Context): Promise<Target> {
    const target = Target.from(value, "assignee");
    const allowed = this.settings.assignees;
    switch (target.kind) {
      case TargetKind.User: if (!allowed.users) throw invalid("assignee: users are not assigned here"); return target;
      case TargetKind.Role: if (!allowed.roles) throw invalid("assignee: roles are not assigned here"); return target;
      case TargetKind.Agent: if (!allowed.agents.includes(target.id)) throw invalid(`assignee: ${target.id} is not an agent this application assigns`); return target;
      case TargetKind.Record: return this.targets.checked(target.toJSON(), { records: allowed.records, design: [] }, ctx, "assignee");
      default: throw invalid(`assignee: a ${target.kind} is not assigned`);
    }
  }
}
