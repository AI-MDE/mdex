// WorkItem's Entity Class: the runtime's work item (the work-items Feature), with HR's rule on it
// (specs/design/capabilities/ad-hoc-work/design.json): a case at the top, its tasks directly under it.
import { WorkItemClass, type Context } from "@omnibuilder/runtime";

type Rec = Record<string, unknown>;

export const CASE = "Case";

export class WorkItem extends WorkItemClass {
  /** case-structure: a Case has no parent; any other type has a parent that is a Case. */
  async caseStructure(record: Rec, ctx: Context) {
    const parent = record.parent ? await ctx.tx.get(this.name, String(record.parent)) : undefined;
    if (record.type === CASE) {
      if (record.parent) this.refuse("A case sits at the top: it cannot be under another work item.");
      return true;
    }
    if (!parent) this.refuse(`A ${record.type} sits directly under a case: choose its case.`);
    if (parent!.type !== CASE) this.refuse(`A ${record.type} sits directly under a case, not under a ${parent!.type}.`);
    return true;
  }
}
