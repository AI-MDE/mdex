// Where the engine hands each transaction's business events (docs/business-events.md §3): in its
// outermost beforeCommit, after every hook (what they wrote is part of it), in the same store
// transaction, so an occurrence is stored with the change that produced it, or not at all; and,
// once it has committed, so delivery starts. The runtime's BusinessEvents is one.
import type { TransactionData } from "../entity/types.ts";
import type { Raised } from "../events/types.ts";

export interface BusinessEventSink {
  record(data: TransactionData, raised: Raised[], context: { correlationId?: string; causationId?: string }): Promise<unknown>;
  afterCommit(): void;
}
