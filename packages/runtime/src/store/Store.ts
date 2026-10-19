// The storage interface the engine uses: the JSON store (JsonStore.ts) and the PostgreSQL store
// (PostgresStore.ts) implement it, and the records they keep.
import { conflict } from "../engine/errors.ts";

export type StoredRecord = Record<string, unknown>;
export type HistoryEvent = { action: string; at: string; actor: string; record: StoredRecord };
export type PutOptions = { expect?: { attribute: string; value: unknown } };
export const staleWrite = () => conflict("This record was changed by someone else since you read it: refresh it and try again.");

export interface Store {
  get(entity: string, id: string): StoredRecord | undefined | Promise<StoredRecord | undefined>;
  all(entity: string): StoredRecord[] | Promise<StoredRecord[]>;
  /**
   * Stores the record. With `expect`, only if the stored record's attribute still has that value
   * (optimistic concurrency: the version the writer read); otherwise it is a conflict, and nothing
   * is written. The comparison and the write are one step.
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
  /** Runs `work` as one unit: if it throws, every change it made is undone. Nested calls join the outer one. */
  transaction<T>(work: () => Promise<T>): Promise<T>;
}
