// Entity Classes of the ad-hoc-work capability's own rules on the concepts the work-items Feature
// contributes (method/optional-features/collaboration/work-items.md), given to the runtime by app.ts.
// Each extends the runtime's class for its concept, which keeps the Feature's fixed rules (identity,
// the hierarchy, lists, targets, history); what is added here is the application's, by type code.
import { WorkItemClass, AssignmentClass, type Context } from "@ai-mde/runtime";

type Rec = Record<string, any>;
type Outcome = true | { passed: false; message: string };
const refuse = (message: string): Outcome => ({ passed: false, message });
const CASE = "Case", RESPONSIBLE = "Responsible";
const blank = (value: unknown) => value == null || value === "";

export class WorkItem extends WorkItemClass {
  /** case-structure (business-rules/case-structure.md): a Case at the top; any other type directly under a Case. */
  async caseStructure(record: Rec, _ctx: Context): Promise<Outcome> {
    if (record.type === CASE) return blank(record.parent) ? true : refuse("A case is at the top: it has no parent.");
    if (blank(record.parent)) return refuse("A task sits under a case: choose its case.");
    const parent = await this.engine.readOne(this.name, String(record.parent));
    return parent?.type === CASE ? true : refuse("A task sits directly under a case.");
  }
}

export class Assignment extends AssignmentClass {
  /** single-responsible: a new Responsible ends the current one, in the same transaction; it is kept, ended. */
  async beforeCreate(record: Rec, ctx: Context): Promise<void> {
    if (record.type === RESPONSIBLE) for (const current of await this.#responsible(record)) await this.unassign(current, ctx);
    await super.beforeCreate(record, ctx);
  }

  /** single-responsible (business-rules/single-responsible.md): at most one active Responsible per work item. */
  async singleResponsible(record: Rec, _ctx: Context): Promise<Outcome> {
    if (record.type !== RESPONSIBLE) return true;
    const others = (await this.#responsible(record)).filter((a) => a.id !== record.id);
    return others.length ? refuse("A work item has one Responsible at a time.") : true;
  }

  async #responsible(record: Rec): Promise<Rec[]> {
    return (await this.engine.readWhere(this.name, { workItem: record.workItem })).filter((a) => a.type === RESPONSIBLE && a.active === true);
  }
}
