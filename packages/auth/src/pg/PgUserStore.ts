// A UserStore over PostgreSQL, for an application's own backend (NestJS, Express): the users in one
// table, `mde_users` by default — the id, the email (unique: one person, one user), and the user as
// JSON. It takes whatever runs a query (a `pg` Pool, or the client of the transaction in progress,
// so a record and its user are stored together), and depends on no driver itself.
//
//   new PgUserStore({ queryable: () => currentClientOrPool })
//   PgUserStore.migration()   the table, for the application's migrations
import { User } from "../User.ts";
import type { UserData } from "../types.ts";
import type { UserStore } from "../UserStore.ts";
import { AuthError } from "../AuthError.ts";

/** Anything that runs a parameterized query the way `pg` does. */
export type Queryable = { query(sql: string, values?: unknown[]): Promise<{ rows: any[] }> };

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;
const UNIQUE_VIOLATION = "23505";

export class PgUserStore implements UserStore {
  readonly #queryable: () => Queryable;
  readonly #table: string;

  constructor({ queryable, table = "mde_users" }: { queryable: Queryable | (() => Queryable); table?: string }) {
    if (!IDENTIFIER.test(table)) throw new Error(`PgUserStore: "${table}" is not a plain table name`);
    this.#queryable = typeof queryable === "function" ? queryable : () => queryable;
    this.#table = table;
  }

  /** The table, as a migration creates it. */
  static migration(table = "mde_users") {
    if (!IDENTIFIER.test(table)) throw new Error(`PgUserStore: "${table}" is not a plain table name`);
    return `CREATE TABLE IF NOT EXISTS ${table} (\n  id text PRIMARY KEY,\n  email text NOT NULL UNIQUE,\n  data jsonb NOT NULL\n);\nCREATE INDEX IF NOT EXISTS ${table}_links ON ${table} USING gin ((data -> 'links'));`;
  }

  async get(id: string) {
    return this.#one(`SELECT data FROM ${this.#table} WHERE id = $1`, [id]);
  }

  async findByEmail(email: string) {
    return this.#one(`SELECT data FROM ${this.#table} WHERE email = $1`, [email]);
  }

  async findByRecord(entity: string, id: string) {
    return this.#one(`SELECT data FROM ${this.#table} WHERE data -> 'links' @> $1::jsonb LIMIT 1`, [JSON.stringify([{ entity, id }])]);
  }

  async list() {
    const { rows } = await this.#queryable().query(`SELECT data FROM ${this.#table} ORDER BY email`);
    return rows.map((row) => new User(row.data as UserData));
  }

  async save(user: User) {
    const data = user.toData();
    try {
      await this.#queryable().query(
        `INSERT INTO ${this.#table} (id, email, data) VALUES ($1, $2, $3::jsonb) ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, data = EXCLUDED.data`,
        [data.id, data.email, JSON.stringify(data)],
      );
    } catch (error) {
      if ((error as { code?: string })?.code === UNIQUE_VIOLATION) throw AuthError.conflict(`The email ${data.email} belongs to another user.`);
      throw error;
    }
  }

  async #one(sql: string, values: unknown[]) {
    const { rows } = await this.#queryable().query(sql, values);
    return rows[0] ? new User(rows[0].data as UserData) : undefined;
  }
}
