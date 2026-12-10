// The JSON store: an application's records in memory, persisted to one JSON file (app/data/data.json)
// after every committed change. Storage only: it knows nothing of rules, references, or
// authorization, which are the engine's (see ../engine/Engine.ts). Records go in and come out as
// copies, so nothing outside can change stored state by mutating an object it was given.
//
// It implements the storage interface the engine uses (Store.ts), as the PostgreSQL store does.
import fs from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import type { Store, StoredRecord, HistoryEvent, PutOptions } from "./Store.ts";
import { staleWrite, sameValue } from "./Store.ts";

type Snapshot = { type?: string; records?: Record<string, StoredRecord[]>; history?: Record<string, Record<string, HistoryEvent[]>>; documents?: Record<string, Record<string, StoredRecord>> };
type Model = { entities: Map<string, { key?: string }> };
type Kind = "record" | "document" | "history";
/** How to undo one change: the value before it (a history's length before it). */
type Undo = { kind: Kind; table: string; id: string; before: StoredRecord | number | undefined };

const keyOf = (kind: Kind, table: string, id: string) => `${kind}\u0000${table}\u0000${id}`;

export class JsonStore implements Store {
  private readonly keys: Map<string, string>;
  private data = new Map<string, Map<string, StoredRecord>>();
  private historyData = new Map<string, Map<string, HistoryEvent[]>>();
  private documentData = new Map<string, Map<string, StoredRecord>>();
  // Whether the running code is inside a transaction, and the one before the next to run.
  private readonly inside = new AsyncLocalStorage<boolean>();
  private queue: Promise<unknown> = Promise.resolve();
  // The open transaction's changes: how to undo each (a savepoint undoes back to its mark), and,
  // for each thing it changed, the value it had before the transaction began, which is what a read
  // from outside the transaction sees until it commits.
  private journal: Undo[] = [];
  private readonly originals = new Map<string, StoredRecord | number | undefined>();
  private open = false;
  readonly file: string | null;

  /** `file`: where the data is persisted; none keeps it in memory only (tests). */
  constructor({ entities }: Model, file: string | null = null) {
    this.keys = new Map([...entities].map(([name, entity]) => [name, entity.key || "id"]));
    for (const name of this.keys.keys()) { this.data.set(name, new Map()); this.historyData.set(name, new Map()); }
    this.file = file;
  }

  /** Whether the data file exists and was read (when not, the caller loads the seed). */
  load(): boolean {
    if (!this.file || !fs.existsSync(this.file)) return false;
    this.hydrate(JSON.parse(fs.readFileSync(this.file, "utf8")));
    return true;
  }

  // ---- reads: inside a transaction, what it has written; outside, only what is committed ----

  /** Whether this read must not see the open transaction's changes. */
  private get committedOnly() { return this.open && !this.inside.getStore(); }

  private before(kind: Kind, table: string, id: string): { changed: boolean; value?: StoredRecord | number } {
    const key = keyOf(kind, table, id);
    return this.committedOnly && this.originals.has(key) ? { changed: true, value: this.originals.get(key) } : { changed: false };
  }

  get(entity: string, id: string) {
    const was = this.before("record", entity, String(id));
    const record = was.changed ? was.value as StoredRecord | undefined : this.table(entity).get(String(id));
    return record ? structuredClone(record) : undefined;
  }

  all(entity: string) {
    const rows = new Map(this.table(entity));
    if (this.committedOnly) {
      for (const id of [...rows.keys(), ...this.changedIds("record", entity)]) {
        const was = this.before("record", entity, id);
        if (!was.changed) continue;
        if (was.value === undefined) rows.delete(id); else rows.set(id, was.value as StoredRecord);
      }
    }
    return [...rows.values()].map((r) => structuredClone(r));
  }

  find(entity: string, where: Record<string, unknown>) {
    const wanted = Object.entries(where);
    return this.all(entity).filter((r) => wanted.every(([attribute, value]) => sameValue(r[attribute], value)));
  }

  history(entity: string, id: string) {
    const events = this.historyData.get(entity)?.get(String(id)) ?? [];
    const was = this.before("history", entity, String(id));
    return structuredClone(was.changed ? events.slice(0, was.value as number) : events);
  }

  document(collection: string, id: string) {
    const was = this.before("document", collection, String(id));
    const document = was.changed ? was.value as StoredRecord | undefined : this.documentData.get(collection)?.get(String(id));
    return document ? structuredClone(document) : undefined;
  }

  documents(collection: string) {
    const rows = new Map(this.documentData.get(collection) ?? []);
    if (this.committedOnly) {
      for (const id of [...rows.keys(), ...this.changedIds("document", collection)]) {
        const was = this.before("document", collection, id);
        if (!was.changed) continue;
        if (was.value === undefined) rows.delete(id); else rows.set(id, was.value as StoredRecord);
      }
    }
    return [...rows.values()].map((d) => structuredClone(d));
  }

  private changedIds(kind: Kind, table: string) {
    const prefix = keyOf(kind, table, "");
    return [...this.originals.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  }

  // ---- writes: noted in the open transaction, so it can undo them ----

  put(entity: string, id: string, record: StoredRecord, { expect }: PutOptions = {}) {
    const table = this.table(entity), key = String(id);
    if (expect && String(table.get(key)?.[expect.attribute] ?? "") !== String(expect.value ?? "")) throw staleWrite();
    this.note("record", entity, key, table.get(key));
    table.set(key, structuredClone(record));
  }

  remove(entity: string, id: string) {
    const table = this.table(entity), key = String(id);
    this.note("record", entity, key, table.get(key));
    return table.delete(key);
  }

  appendHistory(entity: string, id: string, event: HistoryEvent) {
    const byId = this.historyData.get(entity);
    if (!byId) throw new Error(`Unknown entity: ${entity}`);
    const events = byId.get(String(id)) ?? [];
    this.note("history", entity, String(id), events.length);
    events.push(structuredClone(event));
    byId.set(String(id), events);
  }

  putDocument(collection: string, id: string, document: StoredRecord) {
    const byId = this.documentData.get(collection) ?? this.documentData.set(collection, new Map()).get(collection)!;
    this.note("document", collection, String(id), byId.get(String(id)));
    byId.set(String(id), structuredClone(document));
  }

  removeDocument(collection: string, id: string) {
    const byId = this.documentData.get(collection);
    if (!byId?.has(String(id))) return false;
    this.note("document", collection, String(id), byId.get(String(id)));
    return byId.delete(String(id));
  }

  /** Notes how to undo a change made in the open transaction (a write outside one is not undone). */
  private note(kind: Kind, table: string, id: string, before: StoredRecord | number | undefined) {
    if (!this.inside.getStore()) return;
    this.journal.push({ kind, table, id, before });
    const key = keyOf(kind, table, id);
    if (!this.originals.has(key)) this.originals.set(key, typeof before === "object" ? structuredClone(before) : before);
  }

  private undo({ kind, table, id, before }: Undo) {
    if (kind === "history") {
      const events = this.historyData.get(table)?.get(id);
      if (events) events.length = before as number;
      return;
    }
    const rows = kind === "record" ? this.table(table) : this.documentData.get(table);
    if (!rows) return;
    if (before === undefined) rows.delete(id); else rows.set(id, before as StoredRecord);
  }

  // A transaction notes how to undo each change; an error undoes them. A nested transaction is a
  // savepoint: its own failure undoes its own changes even when an outer caller catches the error
  // and goes on (the seed skips a refused record). Only the outermost transaction persists, once,
  // when it commits.
  //
  // Transactions run one at a time: a request's transaction waits for the one before it, so two
  // requests never interleave their writes, and one's rollback never undoes the other's committed
  // change. A read from outside the open transaction sees what was committed before it began.
  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.inside.getStore()) return this.savepoint(work);
    const run = this.queue.then(() => this.inside.run(true, async () => {
      this.open = true;
      try {
        const result = await this.savepoint(work);
        this.save();
        return result;
      } finally {
        this.open = false;
        this.journal = [];
        this.originals.clear();
      }
    }));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async savepoint<T>(work: () => Promise<T>): Promise<T> {
    const mark = this.journal.length;
    try {
      return await work();
    } catch (error) {
      for (let i = this.journal.length - 1; i >= mark; i--) this.undo(this.journal[i]);
      this.journal.length = mark;
      throw error;
    }
  }

  snapshot(): Snapshot {
    return structuredClone({
      type: "data",
      records: Object.fromEntries([...this.data].map(([name, records]) => [name, [...records.values()]])),
      history: Object.fromEntries([...this.historyData].map(([name, byId]) => [name, Object.fromEntries(byId)])),
      documents: Object.fromEntries([...this.documentData].map(([collection, byId]) => [collection, Object.fromEntries(byId)])),
    });
  }

  // Replaces each entity's records entirely, and the documents.
  // Data for an entity the model no longer declares is skipped with a warning, not fatal.
  hydrate(snapshot: Snapshot) {
    for (const [name, records] of Object.entries(snapshot.records || {})) {
      const key = this.keys.get(name);
      if (!key) { console.warn(`[json-store] skipping data for unknown entity "${name}" (${records.length} record(s))`); continue; }
      const table = this.table(name);
      table.clear();
      for (const record of records) {
        const id = record[key];
        if (id == null || id === "") throw new Error(`A stored ${name} record has no ${key}`);
        table.set(String(id), structuredClone(record));
      }
    }
    for (const [name, byId] of Object.entries(snapshot.history || {})) {
      const target = this.historyData.get(name);
      if (!target) { console.warn(`[json-store] skipping history for unknown entity "${name}"`); continue; }
      target.clear();
      for (const [id, events] of Object.entries(byId)) target.set(id, structuredClone(events));
    }
    this.documentData = new Map(Object.entries(snapshot.documents || {}).map(([collection, byId]) => [collection, new Map(Object.entries(structuredClone(byId)))]));
  }

  // Written to a temporary file and renamed into place, so a crash mid-write never leaves a
  // half-written data file.
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(this.snapshot(), null, 2));
    fs.renameSync(temporary, this.file);
  }

  private table(entity: string) {
    const table = this.data.get(entity);
    if (!table) throw new Error(`Unknown entity: ${entity}`);
    return table;
  }
}
