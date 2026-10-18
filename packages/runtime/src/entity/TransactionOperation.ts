import type { Rec, OperationAction, TransactionOperationData } from "./types.ts";

/**
 * One operation a transaction carried out, in order: what it did to which record, with the record
 * as it was before (`current`) and as it was written (`record`).
 */
export class TransactionOperation {
  /** The entity whose record changed. */
  readonly entity: string;
  /** The operation as the design names it: create, update, a transition, a custom operation … */
  readonly operation: string;
  /** What it did to the record: create, update, transition, or delete. */
  readonly action: OperationAction;
  /** The record as written (on a delete, as it was). */
  readonly record: Rec;
  /** The record before it, on an update, a transition or a delete. */
  readonly current?: Rec;
  /** What the caller sent. */
  readonly input: Rec;
  readonly at: string;
  /** The record's key value. */
  readonly id: string;

  constructor({ entity, operation, action, id, record, current, input = {} }: { entity: string; operation: string; action: OperationAction; id: string; record: Rec; current?: Rec; input?: Rec }) {
    this.entity = entity;
    this.id = id;
    this.operation = operation;
    this.action = action;
    this.record = record;
    this.current = current;
    this.input = input;
    this.at = new Date().toISOString();
  }

  /** The attributes whose value it changed (every one written, on a create). */
  changed(): string[] {
    const before = this.current;
    if (!before) return Object.keys(this.record);
    return Object.keys(this.record).filter((a) => JSON.stringify(this.record[a]) !== JSON.stringify(before[a]));
  }

  toJSON(): TransactionOperationData {
    return { entity: this.entity, operation: this.operation, action: this.action, id: this.id, record: this.record, ...(this.current ? { before: this.current } : {}), changed: this.changed(), input: this.input, at: this.at };
  }
}
