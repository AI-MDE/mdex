// The data shapes the Entity Classes, their hooks and the Features' handlers pass around.
import type { StoredRecord } from "../store/Store.ts";
import type { Context } from "./Context.ts";

export type Rec = StoredRecord;

/** Who is calling: from the Authenticator (@omnibuilder/auth): the user, every role it holds, and the
 *  business records it is (`[{ entity: "Employee", id: "e1" }]`). In AUTH_MODE=none, the actor and
 *  role the caller names. */
export type Principal = { id: string; name: string; roles: string[]; email?: string; records?: { entity: string; id: string }[] };

/** What an operation did to a record. */
export type OperationAction = "create" | "update" | "transition" | "delete";

/** The condition a write must meet: the stored record still has this value (optimistic concurrency). */
export type Expect = { attribute: string; value: unknown };

/** A Feature's handler at a lifecycle point: `(subject, ctx, ...rest)`, the subject being the point's (a record, a query, the rows, the transaction's data). */
export type Handler = (subject: any, ctx: Context, ...rest: any[]) => unknown;

/**
 * The transaction's data, as one plain JSON object: what the commit-time hooks receive (a copy, so a
 * hook cannot change the transaction through it), and what an event or an outbox can carry as is.
 */
export type TransactionData = {
  id: string;
  /** What the transaction carried out: a use case, or an entity's operation. */
  operation: string;
  principal: Principal;
  /** Every operation, in order, with its records. */
  operations: TransactionOperationData[];
};
export type TransactionOperationData = {
  entity: string; operation: string; action: OperationAction;
  /** The record's key value. */
  id: string;
  /** The record as written (on a delete, as it was). */
  record: Rec;
  /** The record before it, on an update, a transition or a delete. */
  before?: Rec;
  /** The attributes it changed (every one written, on a create). */
  changed: string[];
  input: Rec;
  at: string;
};
