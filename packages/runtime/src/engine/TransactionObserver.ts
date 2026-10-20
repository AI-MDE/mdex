// The application-wide transaction hooks (docs/runtime-application-architecture.md §9): the
// Application gets every transaction's, before each changed entity's Entity Class does, and it alone
// gets `beforeTransaction`, before anything has changed. Each is optional.
import type { Context } from "../entity/Context.ts";
import type { TransactionData } from "../entity/types.ts";

export interface TransactionObserver {
  /** Before the transaction begins: may refuse (nothing has started). */
  beforeTransaction?(ctx: Context): Promise<void> | void;
  /** In the transaction, after all its operations: may refuse (everything rolls back). */
  beforeCommit?(data: TransactionData, ctx: Context): Promise<void> | void;
  /** After commit: never changes the outcome. */
  afterCommit?(data: TransactionData, ctx: Context): Promise<void> | void;
  afterRollback?(data: TransactionData, ctx: Context, error: unknown): Promise<void> | void;
  afterTransaction?(data: TransactionData, ctx: Context, outcome: "committed" | "rolledBack"): Promise<void> | void;
}
