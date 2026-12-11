// The skeleton's one Entity Class: the code rule the design names (unique-heading), which no condition can say.
import { EntityClass, type Context } from "@omnibuilder/runtime";

type Rec = Record<string, unknown>;

export class NotebookPage extends EntityClass {
  /** unique-heading: no other page of the same notebook has this heading. */
  async uniqueHeading(record: Rec, ctx: Context) {
    const pages = await ctx.tx.records("NotebookPage");
    return !pages.some((p) => p.id !== record.id && p.notebook === record.notebook && String(p.heading).trim().toLowerCase() === String(record.heading).trim().toLowerCase());
  }
}
