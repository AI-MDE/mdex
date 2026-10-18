import { randomUUID } from "node:crypto";
import type { Rec, Principal, TransactionData } from "./types.ts";
import type { TransactionHost } from "./TransactionHost.ts";
import type { TransactionOperation } from "./TransactionOperation.ts";

/**
 * The transaction a call is part of. Reads through it see what the transaction has written so far;
 * `run` makes a further change in it, as the same principal, authorized as a request would be.
 */
export class Transaction {
  readonly id: string;
  /** What it has carried out so far, in order. */
  readonly operations: TransactionOperation[] = [];
  readonly principal: Principal;
  /** What it carries out: a use case, or an entity's operation. */
  operation: string;
  readonly #host: TransactionHost;
  readonly #caller: unknown;

  constructor(host: TransactionHost, principal: Principal, caller: unknown, operation = "", id: string = randomUUID().slice(0, 8)) {
    this.#host = host;
    this.principal = principal;
    this.#caller = caller;
    this.operation = operation;
    this.id = id;
  }

  records(entity: string): Promise<Rec[]> { return this.#host.readAll(entity); }
  get(entity: string, id: string): Promise<Rec | undefined> { return this.#host.readOne(entity, id); }
  run(entity: string, operation: string, args: Rec = {}): Promise<unknown> { return this.#host.runAs(this.#caller, entity, operation, args); }

  /** The entities it changed, in the order each first changed. */
  changedEntities(): string[] { return [...new Set(this.operations.map((o) => o.entity))]; }

  /** Its data, as one plain JSON object (a fresh copy each time). */
  data(): TransactionData {
    return JSON.parse(JSON.stringify({ id: this.id, operation: this.operation, principal: this.principal, operations: this.operations }));
  }
}
