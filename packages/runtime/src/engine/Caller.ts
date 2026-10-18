// Who is asking the engine, until there is an Authenticator (docs/runtime-application-architecture.md §7).
import type { Principal } from "../entity/types.ts";

/** Who is asking: the actor recorded in history, the role checked against Authorization, and the
 *  development bypass that skips those checks. */
export type Caller = { actor?: string; role?: string; bypass?: boolean };
export const SYSTEM: Caller = { actor: "System", bypass: true };

/** The principal for a caller: until there is an Authenticator, the actor and the role it names. */
export const principalOf = (caller: Caller): Principal => {
  const id = caller.actor || "Workbench user";
  return { id, name: id, roles: caller.role ? [caller.role] : [] };
};
