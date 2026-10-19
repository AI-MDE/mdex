// Who is asking the engine: the principal authentication gave (src/auth/RuntimeAuth.ts), and the
// development bypass that skips the Authorization checks (the system, the Workbench).
import type { Principal } from "../entity/types.ts";

/** Who is asking: the principal (recorded in history, its roles checked against Authorization), and
 *  the development bypass that skips those checks. */
export type Caller = { principal?: Principal; bypass?: boolean };

export const SYSTEM_PRINCIPAL: Principal = { id: "System", name: "System", roles: [] };
export const SYSTEM: Caller = { principal: SYSTEM_PRINCIPAL, bypass: true };

/** Who it is when the caller names no one: no roles, so a declared policy refuses it. */
export const ANONYMOUS: Principal = { id: "Anonymous", name: "Anonymous", roles: [] };

/** The caller's principal. */
export const principalOf = (caller: Caller): Principal => caller.principal ?? ANONYMOUS;
