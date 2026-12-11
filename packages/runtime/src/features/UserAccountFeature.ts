import { AuthError } from "@omnibuilder/auth";
import { Feature } from "./Feature.ts";
import type { EntityClass } from "../entity/EntityClass.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import type { Rec } from "../entity/types.ts";
import type { Context } from "../entity/Context.ts";
import { RuntimeError } from "../engine/errors.ts";
import { UserAccountMappings, USER_ACCOUNT } from "../auth/UserAccountMappings.ts";

/**
 * user-account: the entity's records are people who log in (docs/authentication.md §2). After each
 * create, update and transition, the record's user is found or created and linked; after a delete
 * (or a soft delete), its link is made inactive. In the record's transaction, so a refusal (an
 * email that is not one) undoes the record's change too. The users are the engine's to keep
 * (`engine.users`): an engine made without them keeps none.
 */
export class UserAccountFeature extends Feature {
  constructor() { super(USER_ACCOUNT); }

  initHooks(entity: EntityClass, config: any = {}) {
    if (config.enabled === false) return;
    const mapping = UserAccountMappings.of(entity.entity, config);
    // Linking to a user who already exists (and so giving them this record's roles) is for the
    // system and the user administrator only; anyone else gives the record a new user, or none.
    const saved = (record: Rec, ctx: Context) => this.#provision(entity, (users) => users.recordSaved(mapping, record, { mayLinkExisting: entity.engine.linksUsers(ctx.principal) }));
    entity.addHandler(LifecyclePoint.AfterCreate, saved);
    entity.addHandler(LifecyclePoint.AfterUpdate, saved);
    entity.addHandler(LifecyclePoint.AfterTransition, saved);
    entity.addHandler(LifecyclePoint.AfterDelete, (record: Rec) => this.#provision(entity, (users) => users.recordRemoved(mapping, record)));
  }

  /** A refusal is the runtime's, with the same status and code. */
  async #provision(entity: EntityClass, work: (users: NonNullable<EntityClass["engine"]["users"]>) => Promise<unknown>) {
    const users = entity.engine.users;
    if (!users) return;
    try { await work(users); }
    catch (error) {
      if (error instanceof AuthError) throw new RuntimeError(error.status, error.message, [], { code: error.code });
      throw error;
    }
  }
}
