// May this principal do this, and which records may it read (docs/runtime-application-architecture.md
// §11). The engine asks it for every operation and every read that returns records to the caller;
// the development bypass skips it. An application replaces it in `configure(c)`, usually by extending
// GrantAuthorizer and adding its own decisions after the grants, never instead of them.
import type { EntityDefinition } from "../meta/model-types.ts";
import type { Principal, Rec } from "../entity/types.ts";

/** Whether an operation is allowed, and why. */
export type Decision = { allowed: boolean; reason: string };

/** The records a principal may read of an entity: a condition every one it gets back meets. */
export type Restriction = (record: Rec) => boolean;

export interface Authorizer {
  /** May the principal run this operation on this record (the stored one; the new one for a create; none for a list)? */
  authorize(principal: Principal, entity: EntityDefinition, operation: string, record?: Rec): Decision;
  /** The condition on the records it reads of this entity, or null when it may read them all. */
  restrict(principal: Principal, entity: EntityDefinition): Restriction | null;
}
