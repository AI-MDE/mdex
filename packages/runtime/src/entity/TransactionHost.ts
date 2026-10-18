import type { Rec } from "./types.ts";

/** What a transaction needs from the engine: reads in it, and further operations in it. */
export interface TransactionHost {
  readAll(entity: string): Promise<Rec[]>;
  readOne(entity: string, id: string): Promise<Rec | undefined>;
  /** Runs an operation as `caller` (the one the transaction was opened for), joining the transaction. */
  runAs(caller: unknown, entity: string, operation: string, args: Rec): Promise<unknown>;
}
