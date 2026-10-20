// What an operation's code uses to raise a business event by name (docs/business-events.md §3):
// `ctx.events.record("assignment-approved", record, { percent })`. It is kept on the transaction and
// recorded when it commits, checked against the design then: only an event declared `raisedBy: code`,
// on the operation that raises it, with the facts it declares.
import type { Rec } from "./types.ts";
import type { Transaction } from "./Transaction.ts";

export class EventRaiser {
  readonly #tx: Transaction;
  readonly #entity: string;
  readonly #operation: string;

  constructor(tx: Transaction, entity: string, operation: string) {
    this.#tx = tx;
    this.#entity = entity;
    this.#operation = operation;
  }

  /** Raises `type` about `record` (its subject), carrying `facts` in place of the record's own. */
  record(type: string, record: Rec, facts?: Rec): void {
    this.#tx.raised.push({ type, entity: this.#entity, operation: this.#operation, record: { ...record }, ...(facts ? { facts: { ...facts } } : {}) });
  }
}
