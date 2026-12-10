// The storage interface the engine uses: the JSON store (JsonStore.ts) and the PostgreSQL store
// (PostgresStore.ts) implement it, and the records they keep.
import { conflict, RuntimeError } from "../contracts/errors.ts";

export type StoredRecord = Record<string, unknown>;
/** One change of a record: what, when, by whom, the record as it was then, and the request's correlation ID. */
export type HistoryEvent = { action: string; at: string; actor: string; record: StoredRecord; correlationId?: string };
export type PutOptions = { expect?: { attribute: string; value: unknown } };
export const staleWrite = () => conflict("This record was changed by someone else since you read it: refresh it and try again.");

/**
 * Two transactions read and wrote the same records at once, and the store could not keep both: the
 * whole transaction is undone and may simply be run again (`retryable`).
 */
export const concurrentWrite = () => Object.assign(
  new RuntimeError(409, "Someone else changed these records at the same time: try again.", [], { code: "conflict" }),
  { retryable: true },
);

/** Whether a stored value equals a filter's value, compared as text (`?credit=500` matches 500). */
export const sameValue = (stored: unknown, wanted: unknown) => String(stored ?? "") === String(wanted ?? "");

export interface Store {
  /** Reads what is kept, at start: whether there was data (when not, the caller loads the seed). */
  load(): boolean | Promise<boolean>;
  get(entity: string, id: string): StoredRecord | undefined | Promise<StoredRecord | undefined>;
  all(entity: string): StoredRecord[] | Promise<StoredRecord[]>;
  /**
   * The records whose attributes equal the given values (compared as text), without reading every
   * record: the store narrows the read itself (PostgreSQL: a WHERE on the columns).
   */
  find(entity: string, where: Record<string, unknown>): StoredRecord[] | Promise<StoredRecord[]>;
  /**
   * Stores the record. With `expect`, only if the stored record's attribute still has that value
   * (optimistic concurrency: the version the writer read); otherwise it is a conflict, and nothing
   * is written. The comparison and the write are one step. A new record never replaces another
   * written at the same time with the same key: that is a conflict.
   */
  put(entity: string, id: string, record: StoredRecord, options?: PutOptions): void | Promise<void>;
  remove(entity: string, id: string): boolean | Promise<boolean>;
  history(entity: string, id: string): HistoryEvent[] | Promise<HistoryEvent[]>;
  appendHistory(entity: string, id: string, event: HistoryEvent): void | Promise<void>;
  /**
   * The runtime's own documents, outside the application's entities (the users: collection
   * `users`), kept in the same storage and the same transactions as the records: a JSON object by
   * collection and id.
   */
  document(collection: string, id: string): StoredRecord | undefined | Promise<StoredRecord | undefined>;
  documents(collection: string): StoredRecord[] | Promise<StoredRecord[]>;
  putDocument(collection: string, id: string, document: StoredRecord): void | Promise<void>;
  /** Removes a document (a note thread deleted); whether there was one. */
  removeDocument(collection: string, id: string): boolean | Promise<boolean>;
  /**
   * Runs `work` as one unit: if it throws, every change it made is undone. Nested calls join the
   * outer one, as a savepoint. A read from outside a transaction sees only what is committed.
   */
  transaction<T>(work: () => Promise<T>): Promise<T>;
}
