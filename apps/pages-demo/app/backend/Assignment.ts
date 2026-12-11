// Assignment's Entity Class: the runtime's work-item assignment, with HR's rule on it
// (specs/design/capabilities/ad-hoc-work/design.json): at most one active Responsible per work item.
import { AssignmentClass, type Context } from "@omnibuilder/runtime";

type Rec = Record<string, unknown>;

export const RESPONSIBLE = "Responsible";

export class Assignment extends AssignmentClass {
  /** A new Responsible ends the current one, in the same transaction; it is kept, ended. */
  async assign(none: Rec | undefined, ctx: Context): Promise<Rec> {
    if (ctx.input.type === RESPONSIBLE && ctx.input.workItem) {
      for (const current of await this.#activeResponsible(ctx.input.workItem, ctx)) await ctx.tx.run(this.name, "unassign", { id: current.id });
    }
    return super.assign(none, ctx);
  }

  /** single-responsible: no other active Responsible on the work item. */
  async singleResponsible(record: Rec, ctx: Context) {
    if (record.type !== RESPONSIBLE) return true;
    return !(await this.#activeResponsible(record.workItem, ctx)).some((a) => a.id !== record.id);
  }

  async #activeResponsible(workItem: unknown, ctx: Context): Promise<Rec[]> {
    return (await ctx.tx.where(this.name, { workItem, type: RESPONSIBLE })).filter((a) => a.active === true);
  }
}
