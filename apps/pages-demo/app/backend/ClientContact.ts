// ClientContact's Entity Class: the code rule the design names on it
// (specs/design/capabilities/project-assignments/design.json).
import { EntityClass, type Context } from "@omnibuilder/runtime";

type Rec = Record<string, unknown>;

export class ClientContact extends EntityClass {
  /** client-project-match: the contact's project delivers work for the contact's client. */
  async clientProjectMatch(record: Rec, ctx: Context) {
    const project = await ctx.tx.get("Project", String(record.worksWith));
    return !!project && String(project.deliversWorkFor) === String(record.represents);
  }
}
