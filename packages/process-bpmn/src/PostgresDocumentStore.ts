// BPMN Server's storage port (IDocumentStore) on PostgreSQL: the engine's state in the application's
// own database (docs/Process_Management_Architecture.md §5), one table of JSON documents
//
//   <table> (database text, collection text, key text, doc jsonb, PRIMARY KEY (database, collection, key))
//
// A document's `key` is the value of its collection's unique index (an instance's id, a lock's id, a
// model's name and owner), so the primary key enforces it, across processes, as MongoDB's unique
// index does; a conflict is a DuplicateKeyError. A collection without one gets a random key.
//
// Queries have MongoDB's semantics (the engine's subset, DocumentQuery): the plain equalities are
// narrowed in SQL first, with jsonpath in lax mode (which, like MongoDB, looks into arrays), then the
// whole query is applied to what was read. Dates are kept as `{ "$date": "<ISO>" }` and read back as
// Dates. Reads and writes of one call are one transaction; an update locks the rows it reads.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { DocumentQuery, DuplicateKeyError } from "@ai-mde/bpmn-server";

type Doc = Record<string, any>;
type Query = Record<string, any>;

/** The unique indexes the engine and the adapter declare (createIndex adds others while this store is open). */
const UNIQUE: Record<string, string[]> = {
  wf_instances: ["id"], wf_locks: ["id"], wf_models: ["name", "owner"],
  mde_process_versions: ["id"], mde_process_deliveries: ["id"],
};

export class PostgresDocumentStore {
  readonly #pool: pg.Pool;
  readonly #ownsPool: boolean;
  readonly #table: string;
  readonly #unique = new Map<string, string[]>(Object.entries(UNIQUE));
  #installed: Promise<void> | null = null;

  /** `pool`: the application's pg Pool (or a connection string); `table`: where the documents go. */
  constructor({ pool, connectionString, connection, table = "mde_bpmn_documents" }: { pool?: pg.Pool; connectionString?: string; connection?: pg.PoolConfig; table?: string }) {
    if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error(`Not a table name: ${table}`);
    this.#ownsPool = !pool;
    this.#pool = pool ?? new pg.Pool(connection ?? { connectionString });
    this.#table = table;
  }

  /** Creates the table and its index when absent; done once, before the first call. */
  install(): Promise<void> {
    this.#installed ??= (async () => {
      await this.#pool.query(`CREATE TABLE IF NOT EXISTS ${this.#table} (database text NOT NULL, collection text NOT NULL, key text NOT NULL, doc jsonb NOT NULL, PRIMARY KEY (database, collection, key))`);
      await this.#pool.query(`CREATE INDEX IF NOT EXISTS ${this.#table}_doc ON ${this.#table} USING gin (doc jsonb_path_ops)`);
    })().catch((error) => { this.#installed = null; throw error; });
    return this.#installed;
  }

  async find(database: string, collection: string, query: Query, projection: Doc | null = null, sort: Record<string, 1 | -1> | null = null): Promise<Doc[]> {
    await this.install();
    const rows = await this.#select(this.#pool, database, collection, query ?? {}, false);
    const found = rows.map((r) => r.doc).filter((d) => DocumentQuery.matches(d, query ?? {}));
    return DocumentQuery.sort(found, sort).map((d) => DocumentQuery.project(d, projection));
  }

  async insert(database: string, collection: string, documents: Doc[]): Promise<number> {
    await this.install();
    return this.#transaction(async (client) => {
      for (const doc of documents) await this.#insertOne(client, database, collection, { _id: doc._id ?? randomUUID(), ...doc });
      return documents.length;
    });
  }

  async update(database: string, collection: string, query: Query, update: Doc, options: { upsert?: boolean } = {}): Promise<number> {
    await this.install();
    return this.#transaction(async (client) => {
      const rows = await this.#select(client, database, collection, query ?? {}, true);
      const row = rows.find((r) => DocumentQuery.matches(r.doc, query ?? {}));
      if (!row) {
        if (!options.upsert) return 0;
        await this.#insertOne(client, database, collection, { _id: randomUUID(), ...DocumentQuery.apply(DocumentQuery.seed(query), update) });
        return 1;
      }
      const updated = DocumentQuery.apply(row.doc, update);
      const key = this.#keyOf(collection, updated);
      if (key === row.key) await client.query(`UPDATE ${this.#table} SET doc = $4::jsonb WHERE database = $1 AND collection = $2 AND key = $3`, [database, collection, row.key, JSON.stringify(PostgresDocumentStore.encode(updated))]);
      else {
        await client.query(`DELETE FROM ${this.#table} WHERE database = $1 AND collection = $2 AND key = $3`, [database, collection, row.key]);
        await this.#insertOne(client, database, collection, updated, key);
      }
      return 1;
    });
  }

  async remove(database: string, collection: string, query: Query): Promise<{ deletedCount: number }> {
    await this.install();
    return this.#transaction(async (client) => {
      const rows = (await this.#select(client, database, collection, query ?? {}, true)).filter((r) => DocumentQuery.matches(r.doc, query ?? {}));
      if (rows.length === 0) return { deletedCount: 0 };
      await client.query(`DELETE FROM ${this.#table} WHERE database = $1 AND collection = $2 AND key = ANY($3)`, [database, collection, rows.map((r) => r.key)]);
      return { deletedCount: rows.length };
    });
  }

  async createIndex(_database: string, collection: string, index: Record<string, 1 | -1>, options: { unique?: boolean } = {}): Promise<string | null> {
    await this.install();
    const fields = Object.keys(index);
    if (options.unique) {
      const known = this.#unique.get(collection);
      if (known && known.join() !== fields.join()) throw new Error(`${collection} is keyed by ${known.join(", ")}: a second unique index (${fields.join(", ")}) is not supported`);
      this.#unique.set(collection, fields);
    }
    return fields.map((f) => `${f}_${index[f]}`).join("_");
  }

  async close(): Promise<void> {
    if (this.#ownsPool) await this.#pool.end();
  }

  /** Drops the table: for tests. */
  async drop(): Promise<void> {
    await this.#pool.query(`DROP TABLE IF EXISTS ${this.#table}`);
    this.#installed = null;
  }

  // ---- reading and writing rows ----

  async #select(client: pg.Pool | pg.PoolClient, database: string, collection: string, query: Query, forUpdate: boolean): Promise<{ key: string; doc: Doc }[]> {
    const params: unknown[] = [database, collection];
    const where = PostgresDocumentStore.narrowing(query, params);
    const sql = `SELECT key, doc FROM ${this.#table} WHERE database = $1 AND collection = $2${where.map((w) => ` AND ${w}`).join("")}${forUpdate ? " FOR UPDATE" : ""}`;
    const { rows } = await client.query(sql, params);
    return rows.map((r) => ({ key: r.key, doc: PostgresDocumentStore.decode(r.doc) }));
  }

  async #insertOne(client: pg.PoolClient, database: string, collection: string, doc: Doc, key = this.#keyOf(collection, doc)) {
    await client.query("SAVEPOINT mde_insert");
    try {
      await client.query(`INSERT INTO ${this.#table} (database, collection, key, doc) VALUES ($1, $2, $3, $4::jsonb)`, [database, collection, key, JSON.stringify(PostgresDocumentStore.encode(doc))]);
      await client.query("RELEASE SAVEPOINT mde_insert");
    }
    catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT mde_insert");
      if ((error as { code?: string })?.code === "23505") throw new DuplicateKeyError(`duplicate key in ${collection}: ${key}`);
      throw error;
    }
  }

  #keyOf(collection: string, doc: Doc): string {
    const fields = this.#unique.get(collection);
    const key = fields ? DocumentQuery.indexKey(doc, fields) : null;
    return key ?? `_id:${doc._id ?? randomUUID()}`;
  }

  async #transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    }
    catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
    finally {
      client.release();
    }
  }

  // ---- the SQL narrowing: a superset of the matches, never fewer ----

  /** jsonpath conditions for the query's plain equalities (strings, numbers, booleans), on top-level and dotted paths, and in `$elemMatch`. */
  static narrowing(query: Query, params: unknown[]): string[] {
    const conditions: string[] = [];
    for (const [key, condition] of Object.entries(query)) {
      if (key.startsWith("$")) continue;
      if (PostgresDocumentStore.#scalar(condition)) {
        params.push(JSON.stringify({ v: condition }));
        conditions.push(`jsonb_path_exists(doc, '${PostgresDocumentStore.#path(key)} ? (@ == $v)', $${params.length}::jsonb)`);
      }
      else if (condition && typeof condition === "object" && condition.$elemMatch && typeof condition.$elemMatch === "object") {
        const inner = Object.entries(condition.$elemMatch).filter(([k, v]) => !k.startsWith("$") && PostgresDocumentStore.#scalar(v));
        if (inner.length === 0) continue;
        const vars = Object.fromEntries(inner.map(([, v], i) => [`v${i}`, v]));
        params.push(JSON.stringify(vars));
        const test = inner.map(([k], i) => `${PostgresDocumentStore.#path(k, "@")} == $v${i}`).join(" && ");
        conditions.push(`jsonb_path_exists(doc, '${PostgresDocumentStore.#path(key)}[*] ? (${test})', $${params.length}::jsonb)`);
      }
    }
    return conditions;
  }

  static #scalar(v: unknown) { return typeof v === "string" || typeof v === "number" || typeof v === "boolean"; }

  /** A dotted path as jsonpath, each key quoted. */
  static #path(dotted: string, root = "$") {
    return root + dotted.split(".").map((p) => `."${p.replace(/["\\']/g, "")}"`).join("");
  }

  /** Dates as `{ $date }`, everything else as it is. */
  static encode(value: unknown): unknown {
    if (value instanceof Date) return { $date: value.toISOString() };
    if (Array.isArray(value)) return value.map((v) => PostgresDocumentStore.encode(v));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, PostgresDocumentStore.encode(v)]));
    return value;
  }

  static decode(value: unknown): any {
    if (Array.isArray(value)) return value.map((v) => PostgresDocumentStore.decode(v));
    if (value && typeof value === "object") {
      const keys = Object.keys(value);
      if (keys.length === 1 && keys[0] === "$date") return new Date((value as { $date: string }).$date);
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, PostgresDocumentStore.decode(v)]));
    }
    return value;
  }
}
