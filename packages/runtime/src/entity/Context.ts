// What every Entity Class method, hook and Feature handler receives for one call: the context
// (docs/runtime-application-architecture.md, §9 "The context and transactions"). Nothing about a call is kept anywhere
// else: not on the Entity Class, not in a global.
import type { Logger } from "../services/Logger.ts";
import type { Rec, Principal, Expect } from "./types.ts";
import type { Transaction } from "./Transaction.ts";
import { EventRaiser } from "./EventRaiser.ts";

export type ContextInit = {
  principal: Principal; tx: Transaction; log: Logger; entity: string; operation: string;
  input?: Rec; current?: Rec;
};

export class Context {
  readonly principal: Principal;
  readonly tx: Transaction;
  readonly log: Logger;
  /** The entity whose operation is running (another's, for a rule enforced across entities). */
  readonly entity: string;
  /** create, update, a transition, a code rule's operation … */
  readonly operation: string;
  /** What the caller sent. */
  readonly input: Rec;
  /** The stored record, on an update, a transition, a delete. */
  readonly current?: Rec;
  /** Set by a `beforeDelete` handler: the record is kept, changed by this, instead of removed (soft delete). */
  kept?: Rec;
  /** Set by a `beforeUpdate`/`beforeTransition` handler: the write is made only if this still holds. */
  expected?: Expect;
  /** On a read whose records go back to the caller: the records the caller may read (the Authorizer's restriction). */
  restriction?: (record: Rec) => boolean;

  constructor({ principal, tx, log, entity, operation, input = {}, current }: ContextInit) {
    this.principal = principal;
    this.tx = tx;
    this.log = log;
    this.entity = entity;
    this.operation = operation;
    this.input = input;
    this.current = current;
  }

  /** Raises a business event by name, in this operation (`raisedBy: code` in the design). */
  get events(): EventRaiser { return new EventRaiser(this.tx, this.entity, this.operation); }

  keep(patch: Rec) { this.kept = { ...this.kept, ...patch }; }
  expect(attribute: string, value: unknown) { this.expected = { attribute, value }; }

  /** A context for another call in the same transaction, as the same principal. */
  derive(changes: Partial<ContextInit>): Context {
    return new Context({ principal: this.principal, tx: this.tx, log: this.log, entity: this.entity, operation: this.operation, input: this.input, current: this.current, ...changes });
  }
}
