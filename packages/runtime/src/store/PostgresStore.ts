// The PostgreSQL store: an application's records in its own database, in the tables and columns its
// design names (the Capability Design's `storage.table` and each attribute's and relationship's
// `column`). It is the same storage as the JSON store's, behind the same `Store` interface, so the
// engine runs alike on either. Storage only, as the JSON store: no rules, references, or
// authorization.
//
// The application's tables are its migrations' (`app/migrations/*.sql`, written by the agent): the
// store applies the ones not yet applied, in name order, at start (recorded in `mde_migrations`), and
// never creates an entity's table itself. When every entity's table is empty, `load()` says so and the
// application loads its seed (`seed.json`), as on the JSON store. The store writes only the columns
// a table has, so a model attribute with no column of its own is not stored (a warning says which).
// MDX's own data is relational too, in its own `mde_` tables made here (PostgresDocuments.ts): the
// users, the business events and their deliveries; the audit history (`mde_history`) a row per change
// with the record as it was, whole, in `jsonb`. There is no generic document table.
//
// A transaction is one database transaction on one connection; a nested one is a savepoint, so its
// failure undoes only its own changes. Records come out with attribute names and the application's
// values: dates as `YYYY-MM-DD`, times as ISO strings, numbers as numbers.
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import type { Store, StoredRecord, HistoryEvent, PutOptions } from "./Store.ts";
import { staleWrite, concurrentWrite, sameValue } from "./Store.ts";
import { conflict } from "../engine/errors.ts";
import { TARGET_PARTS } from "../work/Target.ts";
import { PostgresDocuments } from "./PostgresDocuments.ts";
import fs from "node:fs";
import path from "node:path";

type Attribute = { type?: string; column?: string; entity?: string };
type Entity = { name: string; key?: string; attributes?: Record<string, Attribute>; design?: { storage?: { table?: string } } };
type Mapping = { table: string; key: string; keyColumn: string; toColumn: Map<string, string>; toAttribute: Map<string, string>; numbers: Set<string> };

const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const quote = (identifier: string) => `"${identifier.replace(/"/g, '""')}"`;

// Dates and times as text, as the application writes them: a DATE is `YYYY-MM-DD`, not a Date at
// local midnight; a TIMESTAMP an ISO string.
pg.types.setTypeParser(1082, (value: string) => value);
pg.types.setTypeParser(1114, (value: string) => new Date(value + "Z").toISOString());
pg.types.setTypeParser(1184, (value: string) => new Date(value).toISOString());

/** How to reach the database: DATABASE_URL, or DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD. */
export function connectionFrom(environment: Record<string, string | undefined>): pg.PoolConfig {
  if (environment.DATABASE_URL) return { connectionString: environment.DATABASE_URL };
  if (!environment.DB_NAME) throw new Error("MDE_PERSISTENCE=postgres needs DATABASE_URL, or DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD, in the project's .env");
  return { host: environment.DB_HOST || "127.0.0.1", port: Number(environment.DB_PORT || 5432), database: environment.DB_NAME, user: environment.DB_USER, password: environment.DB_PASSWORD, connectionTimeoutMillis: 5000 };
}

/**
 * What a database error means to the engine: a write that lost a race (a serialization failure, a
 * deadlock) is a retryable conflict; a duplicate key, or a reference to a record that is gone, is a
 * conflict; anything else is a fault, as it was.
 */
function refusalOf(error: unknown) {
  const constraint = (error as { constraint?: string })?.constraint;
  switch ((error as { code?: string })?.code) {
    case "40001": case "40P01": return concurrentWrite();
    case "23505": return conflict(`A record with this key or value already exists (${constraint ?? "unique"}).`);
    case "23503": return conflict(`The record refers to, or is referred to by, a record that is not there (${constraint ?? "reference"}).`);
    default: return error;
  }
}

export class PostgresStore implements Store {
  private readonly pool: pg.Pool;
  private readonly mappings = new Map<string, Mapping>();
  private readonly current = new AsyncLocalStorage<{ client: pg.PoolClient; depth: number }>();
  private ready: Promise<void> | undefined;
  private readonly migrations: string | undefined;

  constructor({ entities }: { entities: Map<string, Entity> }, connection: pg.PoolConfig, { migrations }: { migrations?: string } = {}) {
    this.pool = new pg.Pool({ ...connection, max: 5 });
    this.migrations = migrations;
    for (const [name, entity] of entities) {
      const key = entity.key || "id";
      // A target (src/work/Target.ts) is its parts' columns, `<column>_kind` …, each as `<attribute>.<part>`.
      const toColumn = new Map(Object.entries(entity.attributes || {}).flatMap(([a, spec]) => spec.type === "target"
        ? TARGET_PARTS.map((part) => [`${a}.${part}`, `${spec.column || snake(a)}_${part}`] as [string, string])
        : [[a, spec.column || snake(a)] as [string, string]]));
      const numbers = new Set(Object.entries(entity.attributes || {}).filter(([, spec]) => spec.type === "number").map(([a]) => a));
      this.mappings.set(name, { table: entity.design?.storage?.table || `${snake(name)}s`, key, keyColumn: toColumn.get(key) || snake(key), toColumn, toAttribute: new Map(), numbers });
    }
  }

  /**
   * Reads which columns each table has; an entity whose table is missing is an error, naming it. An
   * attribute with no column is not stored, and the log says which, once. A failure (the database is
   * not up yet) is not kept: the next call tries again.
   */
  private prepare() {
    return this.ready ??= (async () => {
      await this.pool.query(`${PostgresDocuments.ddl}\n${PostgresStore.historyDdl}`);
      await this.#migrate();
      const { rows } = await this.pool.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()");
      const columns = new Map<string, Set<string>>();
      for (const r of rows) (columns.get(r.table_name) ?? columns.set(r.table_name, new Set()).get(r.table_name)!).add(r.column_name);
      const missing: string[] = [], unstored: string[] = [];
      for (const [name, m] of this.mappings) {
        const has = columns.get(m.table);
        if (!has) { missing.push(`${name} (table ${m.table})`); continue; }
        for (const [attribute, column] of [...m.toColumn]) if (!has.has(column)) { m.toColumn.delete(attribute); unstored.push(`${name}.${attribute} (${m.table}.${column})`); }
        for (const [attribute, column] of m.toColumn) m.toAttribute.set(column, attribute);
      }
      if (missing.length) throw new Error(`The database has no table for ${missing.join(", ")}: run the application's migrations`);
      if (unstored.length) console.warn(`[postgres-store] not stored, no column: ${unstored.join(", ")}; add them in a migration`);
    })().catch((error) => { this.ready = undefined; throw error; });
  }

  /** The audit history: a row per change, the record as it was then, whole. */
  static readonly historyDdl = `CREATE TABLE IF NOT EXISTS mde_history (
      id bigserial PRIMARY KEY, entity text NOT NULL, record_id text NOT NULL, at timestamptz NOT NULL,
      action text NOT NULL, actor text NOT NULL, correlation_id text, record jsonb NOT NULL);
    CREATE INDEX IF NOT EXISTS mde_history_record ON mde_history (entity, record_id, at);
    CREATE INDEX IF NOT EXISTS mde_history_correlation ON mde_history (correlation_id);`;

  /**
   * The application's migrations not yet applied, in name order, each in its own transaction with its
   * record in `mde_migrations`: a failing one stops the start, naming it, and nothing of it is kept.
   */
  async #migrate() {
    if (!this.migrations || !fs.existsSync(this.migrations)) return;
    await this.pool.query("CREATE TABLE IF NOT EXISTS mde_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const applied = new Set((await this.pool.query("SELECT name FROM mde_migrations")).rows.map((r) => r.name));
    for (const name of fs.readdirSync(this.migrations).filter((f) => f.endsWith(".sql")).sort()) {
      if (applied.has(name)) continue;
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(fs.readFileSync(path.join(this.migrations, name), "utf8"));
        await client.query("INSERT INTO mde_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw new Error(`The migration ${name} failed, and nothing of it was applied: ${(error as Error).message}`);
      } finally { client.release(); }
    }
  }

  /** Whether there are records: none in any entity's table, and the application loads its seed. */
  async load(): Promise<boolean> {
    await this.prepare();
    for (const m of this.mappings.values()) if ((await this.pool.query(`SELECT 1 FROM ${quote(m.table)} LIMIT 1`)).rowCount) return true;
    return false;
  }

  private async query(sql: string, values: unknown[] = []) {
    await this.prepare();
    try { return await (this.current.getStore()?.client ?? this.pool).query(sql, values); }
    catch (error) { throw refusalOf(error); }
  }

  private mapping(entity: string) {
    const m = this.mappings.get(entity);
    if (!m) throw new Error(`Unknown entity: ${entity}`);
    return m;
  }

  private toRecord(m: Mapping, row: Record<string, unknown>): StoredRecord {
    const record: StoredRecord = {};
    for (const [column, value] of Object.entries(row)) {
      const attribute = m.toAttribute.get(column);
      if (!attribute) continue;
      const dot = attribute.indexOf(".");
      if (dot > 0) {   // a target's part
        if (value == null) continue;
        const target = (record[attribute.slice(0, dot)] ??= {}) as Record<string, unknown>;
        target[attribute.slice(dot + 1)] = value;
        continue;
      }
      record[attribute] = value != null && m.numbers.has(attribute) ? Number(value) : value instanceof Date ? value.toISOString() : value;
    }
    return record;
  }

  async get(entity: string, id: string) {
    const m = this.mapping(entity);
    const { rows } = await this.query(`SELECT * FROM ${quote(m.table)} WHERE ${quote(m.keyColumn)} = $1`, [id]);
    return rows[0] ? this.toRecord(m, rows[0]) : undefined;
  }

  async all(entity: string) {
    const m = this.mapping(entity);
    const { rows } = await this.query(`SELECT * FROM ${quote(m.table)} ORDER BY ${quote(m.keyColumn)}`);
    return rows.map((row) => this.toRecord(m, row));
  }

  async find(entity: string, where: Record<string, unknown>) {
    const m = this.mapping(entity);
    await this.prepare();
    const wanted = Object.entries(where);
    // An attribute with no column of its own cannot be compared in SQL: then every record is read.
    if (wanted.some(([attribute]) => !m.toColumn.has(attribute))) return (await this.all(entity)).filter((r) => wanted.every(([a, v]) => sameValue(r[a], v)));
    const conditions = wanted.map(([attribute], i) => `${quote(m.toColumn.get(attribute)!)}::text = $${i + 1}`);
    const { rows } = await this.query(`SELECT * FROM ${quote(m.table)}${conditions.length ? ` WHERE ${conditions.join(" AND ")}` : ""} ORDER BY ${quote(m.keyColumn)}`, wanted.map(([, v]) => String(v ?? "")));
    return rows.map((row) => this.toRecord(m, row));
  }

  // Inserts the record, or replaces it: each column the table has takes the record's value. With
  // `expect` (optimistic concurrency), it is one statement, UPDATE ... WHERE <key> = $id AND
  // <version> = $read: when no row matches, someone else wrote first, and it is a conflict.
  async put(entity: string, id: string, record: StoredRecord, { expect }: PutOptions = {}) {
    const m = this.mapping(entity);
    await this.prepare();
    const valueOf = (attribute: string) => {
      const dot = attribute.indexOf(".");
      return dot > 0 ? (record[attribute.slice(0, dot)] as Record<string, unknown> | undefined)?.[attribute.slice(dot + 1)] ?? null : record[attribute] ?? null;
    };
    const pairs = [...m.toColumn].map(([attribute, column]) => [column, attribute === m.key ? id : valueOf(attribute)] as const);
    if (expect) {
      const versionColumn = m.toColumn.get(expect.attribute);
      if (!versionColumn) throw new Error(`${entity}: optimistic concurrency needs a ${expect.attribute} column in ${m.table}; add it in the design's extra and a migration`);
      const changes = pairs.filter(([c]) => c !== m.keyColumn);
      const sets = changes.map(([c], i) => `${quote(c)} = $${i + 3}`).join(", ");
      const { rowCount } = await this.query(`UPDATE ${quote(m.table)} SET ${sets} WHERE ${quote(m.keyColumn)} = $1 AND ${quote(versionColumn)} = $2`, [id, expect.value, ...changes.map(([, v]) => v)]);
      if (!rowCount) throw staleWrite();
      return;
    }
    // A change of a stored record is an UPDATE; a new one a plain INSERT, so two records written at
    // once with the same key never replace each other: the second is a conflict (the key's unique
    // index), not a silent overwrite.
    const changes = pairs.filter(([c]) => c !== m.keyColumn);
    if (changes.length) {
      const sets = changes.map(([c], i) => `${quote(c)} = $${i + 2}`).join(", ");
      const { rowCount } = await this.query(`UPDATE ${quote(m.table)} SET ${sets} WHERE ${quote(m.keyColumn)} = $1`, [id, ...changes.map(([, v]) => v)]);
      if (rowCount) return;
    } else if (await this.get(entity, id)) return;
    const columns = pairs.map(([c]) => quote(c)).join(", ");
    const placeholders = pairs.map((_, i) => `$${i + 1}`).join(", ");
    await this.query(`INSERT INTO ${quote(m.table)} (${columns}) VALUES (${placeholders})`, pairs.map(([, v]) => v));
  }

  async remove(entity: string, id: string) {
    const m = this.mapping(entity);
    const { rowCount } = await this.query(`DELETE FROM ${quote(m.table)} WHERE ${quote(m.keyColumn)} = $1`, [id]);
    return (rowCount ?? 0) > 0;
  }

  async history(entity: string, id: string) {
    const { rows } = await this.query("SELECT action, at, actor, correlation_id, record FROM mde_history WHERE entity = $1 AND record_id = $2 ORDER BY at, id", [entity, id]);
    return rows.map((r) => ({ action: r.action, at: new Date(r.at).toISOString(), actor: r.actor, record: r.record, ...(r.correlation_id ? { correlationId: r.correlation_id } : {}) })) as HistoryEvent[];
  }

  async appendHistory(entity: string, id: string, event: HistoryEvent) {
    await this.query("INSERT INTO mde_history (entity, record_id, at, action, actor, correlation_id, record) VALUES ($1, $2, $3, $4, $5, $6, $7)", [entity, id, event.at, event.action, event.actor, event.correlationId ?? null, JSON.stringify(event.record)]);
  }

  // The runtime's own data, each collection in its own tables (PostgresDocuments.ts), in this store's transaction.
  readonly #q = (sql: string, values: unknown[] = []) => this.query(sql, values);

  async document(collection: string, id: string) { return PostgresDocuments.of(collection).get(this.#q, id); }
  async documents(collection: string) { return PostgresDocuments.of(collection).all(this.#q); }
  async putDocument(collection: string, id: string, document: StoredRecord) { await PostgresDocuments.of(collection).put(this.#q, id, document); }
  async removeDocument(collection: string, id: string) { return PostgresDocuments.remove(this.#q, collection, id); }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    await this.prepare();
    const outer = this.current.getStore();
    if (outer) {
      const savepoint = `sp_${++outer.depth}`;
      await outer.client.query(`SAVEPOINT ${savepoint}`);
      try { const result = await work(); await outer.client.query(`RELEASE SAVEPOINT ${savepoint}`); return result; }
      catch (error) { await outer.client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`); throw error; }
    }
    const client = await this.pool.connect();
    try {
      // Serializable: a rule that reads other records (a capacity, a uniqueness) and the write it
      // allows cannot interleave with another transaction's; when they would, one is refused as a
      // retryable conflict (concurrentWrite), and the engine runs it again.
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      const result = await this.current.run({ client, depth: 0 }, work);
      try { await client.query("COMMIT"); } catch (error) { throw refusalOf(error); }
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close() { await this.pool.end(); }
}
