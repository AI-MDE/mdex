// HR-Prototype's code for the MDE runtime (method/metamodel/design/model/entity-class.md): only what
// the design cannot say. Its Entity Classes (code rules, the decision of an assignment request,
// HR's rules on the work-items concepts), the read rule of assignment requests (HRAuthorizer), and
// the demonstration's extra roles: a seeded user who is also, say, a People Manager.
//
//   node app/backend/app.ts      (npm start)
import fs from "node:fs";
import { Application, SYSTEM, type Container } from "@omnibuilder/runtime";
import { ProjectAssignment } from "./ProjectAssignment.ts";
import { AssignmentRequest } from "./AssignmentRequest.ts";
import { ClientContact } from "./ClientContact.ts";
import { WorkItem } from "./WorkItem.ts";
import { Assignment } from "./Assignment.ts";
import { HRAuthorizer } from "./HRAuthorizer.ts";

type UserStore = { findByEmail(email: string): Promise<{ ownRoles: string[]; setOwnRoles(roles: string[]): void } | undefined>; save(user: unknown): Promise<void> };

export class HRPrototype extends Application {
  entityClasses = { ProjectAssignment, AssignmentRequest, ClientContact, WorkItem, Assignment };

  configure(c: Container) {
    c.provide("authorizer", async (c) => new HRAuthorizer((await c.get<{ entities: never }>("model")).entities));
  }

  async onStart() {
    await this.#grantSeedRoles();
  }

  /**
   * The seed's `_roles` ({ email: [roles] }): roles a user linked to a record holds besides the
   * record's (an Employee who is a People Manager). Added once; a role already held is kept.
   */
  async #grantSeedRoles() {
    const file = this.config.folders.seedFile;
    if (!this.auth.settings.local || !fs.existsSync(file)) return;
    const roles = (JSON.parse(fs.readFileSync(file, "utf8"))._roles ?? {}) as Record<string, string[]>;
    const users = this.auth.users as unknown as UserStore;
    await this.engine.transaction(SYSTEM, async () => {
      for (const [email, extra] of Object.entries(roles)) {
        const user = await users.findByEmail(email.toLowerCase());
        if (!user || extra.every((r) => user.ownRoles.includes(r))) continue;
        user.setOwnRoles([...new Set([...user.ownRoles, ...extra])]);
        await users.save(user);
      }
    }, "seed roles");
  }
}

if (import.meta.main) Application.main(HRPrototype);
