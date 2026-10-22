// The engine's state in a JSON file, for an application whose records are a JSON file too
// (MDE_PERSISTENCE=json, one process): the in-memory store, read from the file when it opens, and
// written back whole (a temporary file, then renamed) after each change.
import fs from "node:fs";
import path from "node:path";
import { MemoryDocumentStore } from "@ai-mde/bpmn-server";

export class FileDocumentStore extends MemoryDocumentStore {
  readonly #file: string;

  constructor(file: string) {
    super();
    this.#file = file;
    if (fs.existsSync(file)) {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"), FileDocumentStore.#revive) as { collections: [string, any[]][]; indexes: [string, string[][]][] };
      const self = this as any;
      for (const [name, docs] of saved.collections ?? []) self.collections.set(name, docs);
      for (const [name, fields] of saved.indexes ?? []) self.uniqueIndexes.set(name, fields);
    }
  }

  async insert(database: string, collection: string, documents: any[]) { const n = await super.insert(database, collection, documents); this.#save(); return n; }
  async update(database: string, collection: string, query: any, update: any, options?: { upsert?: boolean }) { const n = await super.update(database, collection, query, update, options); if (n) this.#save(); return n; }
  async remove(database: string, collection: string, query: any) { const r = await super.remove(database, collection, query); if (r.deletedCount) this.#save(); return r; }
  async createIndex(database: string, collection: string, index: Record<string, 1 | -1>, options?: { unique?: boolean }) { const n = await super.createIndex(database, collection, index, options); this.#save(); return n; }

  #save() {
    const self = this as any;
    const data = JSON.stringify({ collections: [...self.collections], indexes: [...self.uniqueIndexes] }, FileDocumentStore.#replace);
    fs.mkdirSync(path.dirname(this.#file), { recursive: true });
    const temporary = `${this.#file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, data);
    fs.renameSync(temporary, this.#file);
  }

  /** Dates kept as `{ "$date": "<ISO>" }`, read back as Dates. */
  static #replace(this: any, key: string, value: unknown) {
    const original = this[key];
    return original instanceof Date ? { $date: original.toISOString() } : value;
  }
  static #revive(_key: string, value: any) {
    return value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 1 && typeof value.$date === "string" ? new Date(value.$date) : value;
  }
}
