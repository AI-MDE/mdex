import { randomUUID } from "node:crypto";
import type { Rec, Principal, TransactionData } from "./types.ts";
import type { TransactionHost } from "./TransactionHost.ts";
import type { TransactionOperation } from "./TransactionOperation.ts";
import type { Raised } from "../events/types.ts";
import { forbidden } from "../contracts/errors.ts";

/**
 * The transaction a call is part of. Reads through it see what the transaction has written so far;
 * `run` makes a further change in it, as the same principal, authorized as a request would be.
 */
export class Transaction {
  readonly id: string;
  /** What it has carried out so far, in order. */
  readonly operations: TransactionOperation[] = [];
  /** The business events its code raised by name (`ctx.events.record`), recorded when it commits. */
  readonly raised: Raised[] = [];
  readonly principal: Principal;
  /** Privilege mode fixed for the lifetime of this transaction. */
  readonly bypass: boolean;
  /** What it carries out: a use case, or an entity's operation. */
  operation: string;
  readonly #host: TransactionHost;
  readonly #caller: unknown;

  constructor(host: TransactionHost, principal: Principal, caller: unknown, operation = "", id: string = randomUUID().slice(0, 8)) {
    this.#host = host;
    this.principal = principal;
    this.bypass = !!(caller && typeof caller === "object" && "bypass" in caller && caller.bypass);
    this.#caller = caller;
    this.operation = operation;
    this.id = id;
  }

  records(entity: string): Promise<Rec[]> { return this.#host.readAll(entity); }
  get(entity: string, id: string): Promise<Rec | undefined> { return this.#host.readOne(entity, id); }
  /** The records whose attributes have these values (compared as text), found by the store. */
  where(entity: string, values: Rec): Promise<Rec[]> { return this.#host.readWhere(entity, values); }
  run(entity: string, operation: string, args: Rec = {}): Promise<unknown> { return this.#host.runAs(this.#caller, entity, operation, args); }
  /** Whether its caller may run `operation` on the record, as a request would be authorized. */
  allows(entity: string, operation: string, record?: Rec): boolean { return this.#host.allowsAs(this.#caller, entity, operation, record); }
  /** Refused (403) unless its caller may run `operation` on the record. */
  authorize(entity: string, operation: string, record?: Rec): void {
    if (!this.allows(entity, operation, record)) throw forbidden(`Not allowed: ${entity}.${operation}`);
  }
  /** A record's history, as its caller may read it. */
  history(entity: string, id: string): Promise<unknown[]> { return this.#host.historyAs(this.#caller, entity, id); }

  /** The entities it changed, in the order each first changed. */
  changedEntities(): string[] { return [...new Set(this.operations.map((o) => o.entity))]; }

  /** Its data, as one plain JSON object (a fresh copy each time). */
  data(): TransactionData {
    return JSON.parse(JSON.stringify({ id: this.id, operation: this.operation, principal: this.principal, operations: this.operations }));
  }
}
