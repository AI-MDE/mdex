// Entity Class of ClientContact (method/metamodel/design/entity-class.md), given to the runtime by
// app.ts: the contact's rules (specs/requirements/capabilities/project-assignments/client/client-contact.md).
import { EntityClass, type Context } from "@ai-mde/runtime";

type Rec = Record<string, any>;
type Outcome = true | { passed: false; message: string };
const refuse = (message: string): Outcome => ({ passed: false, message });

export class ClientContact extends EntityClass {
  /** client-project-match: the contact's project belongs to the contact's client. */
  async clientProjectMatch(record: Rec, ctx: Context): Promise<Outcome> {
    const client = record.represents ?? record.clientId, projectId = record.worksWith ?? record.projectId;
    if (!client || !projectId) return true;   // a missing one is `required`'s to refuse
    const project = await ctx.tx.get("Project", String(projectId));
    if (!project) return true;                 // a missing reference is the runtime's to refuse
    return String(project.deliversWorkFor ?? project.clientId) === String(client) ? true : refuse("The project does not belong to the selected client.");
  }

  /** configured-contact-role: the role is one of the configured roles, the design's list of them. */
  configuredContactRole(record: Rec): Outcome {
    const roles = (this.entity.attributes?.role?.values ?? []) as unknown[];
    return !roles.length || roles.map(String).includes(String(record.role)) ? true : refuse("Select an active administrator-configured contact role.");
  }
}
