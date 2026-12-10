// MDX's own data on PostgreSQL, relational (mde specs/architecture/mdx-persistence-stacks.md): each
// collection the runtime keeps through `Store.document*` has tables of its own, made here, never by
// the application's migrations. The users are rows and columns throughout (`@ai-mde/auth`'s PgUserStore); a business event is a row
// with its whole message in `jsonb` (kept whole, as sent, never edited), its deliveries and attempts
// rows. There is no generic document table: a collection with no tables here is an error.
//
// Every query goes through the store's own `query`, so it runs in the store's transaction: a record,
// its user and its events are stored together or not at all.
import type { StoredRecord } from "./Store.ts";
import { User, type UserData } from "@ai-mde/auth";
import { PgUserStore } from "@ai-mde/auth/pg";

type Query = (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
type Row = Record<string, unknown>;

const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));

/** One collection's tables: made once, read and written as the collection's documents. */
interface Collection {
  readonly ddl: string;
  get(q: Query, id: string): Promise<StoredRecord | undefined>;
  all(q: Query): Promise<StoredRecord[]>;
  put(q: Query, id: string, document: StoredRecord): Promise<void>;
}

/** The users: `@ai-mde/auth`'s PgUserStore, relational (`mde_users`, its roles, its links and their roles), one schema for MDX and any backend. */
class Users implements Collection {
  readonly ddl = PgUserStore.migration();
  #over(q: Query) { return new PgUserStore({ queryable: { query: q } }); }
  async get(q: Query, id: string) { return (await this.#over(q).get(id))?.toData() as StoredRecord | undefined; }
  async all(q: Query) { return (await this.#over(q).list()).map((u) => u.toData() as StoredRecord); }
  async put(q: Query, _id: string, d: StoredRecord) { await this.#over(q).save(new User(d as unknown as UserData)); }
}

/** The business events: a row each, the columns searched by, and the whole message as sent. */
class Events implements Collection {
  readonly ddl = `
    CREATE TABLE IF NOT EXISTS mde_events (
      id text PRIMARY KEY, seq bigint NOT NULL UNIQUE, type text NOT NULL, subject_entity text NOT NULL,
      subject_id text NOT NULL, occurred_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL,
      actor_id text, correlation_id text, causation_id text, transaction_id text, message jsonb NOT NULL);
    CREATE INDEX IF NOT EXISTS mde_events_subject ON mde_events (subject_entity, subject_id);
    CREATE INDEX IF NOT EXISTS mde_events_correlation ON mde_events (correlation_id);`;

  async get(q: Query, id: string) { return (await q("SELECT message FROM mde_events WHERE id = $1", [id])).rows[0]?.message as StoredRecord | undefined; }
  async all(q: Query) { return (await q("SELECT message FROM mde_events ORDER BY seq")).rows.map((r) => r.message as StoredRecord); }

  async put(q: Query, id: string, o: StoredRecord) {
    const subject = (o.subject ?? {}) as Row, actor = o.actor as Row | null;
    await q(`INSERT INTO mde_events (id, seq, type, subject_entity, subject_id, occurred_at, recorded_at, actor_id, correlation_id, causation_id, transaction_id, message)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, o.seq, o.type, subject.entity, subject.id, o.occurredAt, o.recordedAt, actor?.id ?? null, o.correlationId ?? null, o.causationId ?? null, o.transactionId ?? null, JSON.stringify(o)]);
  }
}

/** The outbox's sequence: the last event's, read from the events themselves; stored with each event, so nothing to write. */
class EventMeta implements Collection {
  readonly ddl = "";
  async get(q: Query, id: string) {
    if (id !== "seq") return undefined;
    return { value: Number((await q("SELECT coalesce(max(seq), 0) AS seq FROM mde_events")).rows[0].seq) };
  }
  async all(q: Query) { return [(await this.get(q, "seq"))!]; }
  async put() { /* the seq is each event's own column */ }
}

/** A subscription's row, and the event types it takes. */
class Subscriptions implements Collection {
  readonly ddl = `
    CREATE TABLE IF NOT EXISTS mde_event_subscriptions (
      id text PRIMARY KEY, source text NOT NULL, from_seq bigint NOT NULL, active boolean NOT NULL, created_at timestamptz NOT NULL);
    CREATE TABLE IF NOT EXISTS mde_event_subscription_types (
      subscription_id text NOT NULL REFERENCES mde_event_subscriptions (id) ON DELETE CASCADE, type text NOT NULL,
      PRIMARY KEY (subscription_id, type));`;

  async get(q: Query, id: string) { return (await this.#read(q, "WHERE id = $1", [id]))[0]; }
  async all(q: Query) { return this.#read(q, "", []); }

  async #read(q: Query, where: string, values: unknown[]): Promise<StoredRecord[]> {
    const { rows } = await q(`SELECT * FROM mde_event_subscriptions ${where} ORDER BY id`, values);
    if (!rows.length) return [];
    const { rows: types } = await q("SELECT subscription_id, type FROM mde_event_subscription_types WHERE subscription_id = ANY($1) ORDER BY type", [rows.map((r) => r.id)]);
    return rows.map((r) => ({ id: r.id, source: r.source, fromSeq: Number(r.from_seq), active: r.active, createdAt: iso(r.created_at), types: types.filter((t) => t.subscription_id === r.id).map((t) => t.type) }));
  }

  async put(q: Query, id: string, s: StoredRecord) {
    await q(`INSERT INTO mde_event_subscriptions (id, source, from_seq, active, created_at) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (id) DO UPDATE SET source = EXCLUDED.source, from_seq = EXCLUDED.from_seq, active = EXCLUDED.active`,
    [id, s.source, s.fromSeq, s.active, s.createdAt]);
    await q("DELETE FROM mde_event_subscription_types WHERE subscription_id = $1", [id]);
    for (const type of new Set((s.types as string[] | undefined) ?? [])) await q("INSERT INTO mde_event_subscription_types (subscription_id, type) VALUES ($1, $2)", [id, type]);
  }
}

/** A delivery: one event to one subscription, its state as columns. */
class Deliveries implements Collection {
  readonly ddl = `
    CREATE TABLE IF NOT EXISTS mde_event_deliveries (
      id text PRIMARY KEY, subscription_id text NOT NULL, event_id text NOT NULL, seq bigint NOT NULL,
      subject_entity text NOT NULL, subject_id text NOT NULL, status text NOT NULL, attempts integer NOT NULL,
      claimed_by text, lease_until timestamptz, next_attempt_at timestamptz, last_error text,
      delivered_at timestamptz, discarded_at timestamptz);
    CREATE INDEX IF NOT EXISTS mde_event_deliveries_subscription ON mde_event_deliveries (subscription_id, seq);`;

  #from(r: Row): StoredRecord {
    return { subscriptionId: r.subscription_id, eventId: r.event_id, seq: Number(r.seq), subjectEntity: r.subject_entity, subjectId: r.subject_id,
      status: r.status, attempts: Number(r.attempts), claimedBy: r.claimed_by ?? null, leaseUntil: iso(r.lease_until), nextAttemptAt: iso(r.next_attempt_at),
      lastError: r.last_error ?? null, deliveredAt: iso(r.delivered_at), ...(r.discarded_at ? { discardedAt: iso(r.discarded_at) } : {}) };
  }

  async get(q: Query, id: string) { const r = (await q("SELECT * FROM mde_event_deliveries WHERE id = $1", [id])).rows[0]; return r ? this.#from(r) : undefined; }
  async all(q: Query) { return (await q("SELECT * FROM mde_event_deliveries ORDER BY seq")).rows.map((r) => this.#from(r)); }

  async put(q: Query, id: string, d: StoredRecord) {
    await q(`INSERT INTO mde_event_deliveries (id, subscription_id, event_id, seq, subject_entity, subject_id, status, attempts, claimed_by, lease_until, next_attempt_at, last_error, delivered_at, discarded_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, attempts = EXCLUDED.attempts, claimed_by = EXCLUDED.claimed_by,
        lease_until = EXCLUDED.lease_until, next_attempt_at = EXCLUDED.next_attempt_at, last_error = EXCLUDED.last_error,
        delivered_at = EXCLUDED.delivered_at, discarded_at = EXCLUDED.discarded_at`,
    [id, d.subscriptionId, d.eventId, d.seq, d.subjectEntity, d.subjectId, d.status, d.attempts, d.claimedBy ?? null, d.leaseUntil ?? null, d.nextAttemptAt ?? null, d.lastError ?? null, d.deliveredAt ?? null, d.discardedAt ?? null]);
  }
}

/** Each try at a delivery: a row, never changed. */
class Attempts implements Collection {
  readonly ddl = `
    CREATE TABLE IF NOT EXISTS mde_event_attempts (
      id text PRIMARY KEY, subscription_id text NOT NULL, event_id text NOT NULL, attempt integer NOT NULL,
      claimed_by text NOT NULL, started_at timestamptz NOT NULL, ended_at timestamptz NOT NULL, outcome text NOT NULL, error text);
    CREATE INDEX IF NOT EXISTS mde_event_attempts_delivery ON mde_event_attempts (subscription_id, event_id);`;

  #from(r: Row): StoredRecord {
    return { subscriptionId: r.subscription_id, eventId: r.event_id, attempt: Number(r.attempt), claimedBy: r.claimed_by, startedAt: iso(r.started_at), endedAt: iso(r.ended_at), outcome: r.outcome, ...(r.error ? { error: r.error } : {}) };
  }

  async get(q: Query, id: string) { const r = (await q("SELECT * FROM mde_event_attempts WHERE id = $1", [id])).rows[0]; return r ? this.#from(r) : undefined; }
  async all(q: Query) { return (await q("SELECT * FROM mde_event_attempts ORDER BY started_at")).rows.map((r) => this.#from(r)); }

  async put(q: Query, id: string, a: StoredRecord) {
    await q(`INSERT INTO mde_event_attempts (id, subscription_id, event_id, attempt, claimed_by, started_at, ended_at, outcome, error)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
    [id, a.subscriptionId, a.eventId, a.attempt, a.claimedBy, a.startedAt, a.endedAt, a.outcome, a.error ?? null]);
  }
}

/** MDX's own tables, by the collection the runtime names (RuntimeUserStore, StoreEventOutbox). */
export class PostgresDocuments {
  static readonly collections: ReadonlyMap<string, Collection> = new Map<string, Collection>([
    ["users", new Users()], ["events", new Events()], ["event-meta", new EventMeta()],
    ["event-subscriptions", new Subscriptions()], ["event-deliveries", new Deliveries()], ["event-attempts", new Attempts()],
  ]);

  /** Every table MDX keeps, made when missing: the runtime at start, and `mde prepare`, run it. */
  static readonly ddl = [...PostgresDocuments.collections.values()].map((c) => c.ddl).filter(Boolean).join("\n");

  static of(collection: string): Collection {
    const c = PostgresDocuments.collections.get(collection);
    if (!c) throw new Error(`No PostgreSQL tables for the runtime's collection "${collection}": MDX keeps no generic documents`);
    return c;
  }
}
