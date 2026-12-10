// A UserStore over PostgreSQL, relational: the users in `mde_users` (one row each; the email unique:
// one person, one user), their own roles in `mde_users_roles`, their links to the records they are in
// `mde_users_links`, and each link's roles in `mde_users_link_roles`. No JSON. Used by the MDE runtime
// on PostgreSQL (in its own transactions) and by an application's own backend (NestJS, Express). It
// takes whatever runs a query (a `pg` Pool, or the client of the transaction in progress, so a record
// and its user are stored together), and depends on no driver itself.
//
//   new PgUserStore({ queryable: () => currentClientOrPool })
//   PgUserStore.migration()   the tables, made when missing
import { User } from "../User.ts";
import type { UserData, UserLink } from "../types.ts";
import type { UserStore } from "../UserStore.ts";
import { AuthError } from "../AuthError.ts";

/** Anything that runs a parameterized query the way `pg` does. */
export type Queryable = { query(sql: string, values?: unknown[]): Promise<{ rows: any[] }> };

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;
const UNIQUE_VIOLATION = "23505";
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

export class PgUserStore implements UserStore {
  readonly #queryable: () => Queryable;
  readonly #t: { users: string; roles: string; links: string; linkRoles: string };

  constructor({ queryable, table = "mde_users" }: { queryable: Queryable | (() => Queryable); table?: string }) {
    this.#queryable = typeof queryable === "function" ? queryable : () => queryable;
    this.#t = PgUserStore.#tables(table);
  }

  static #tables(table: string) {
    if (!IDENTIFIER.test(table)) throw new Error(`PgUserStore: "${table}" is not a plain table name`);
    return { users: table, roles: `${table}_roles`, links: `${table}_links`, linkRoles: `${table}_link_roles` };
  }

  /** The tables, made when missing. */
  static migration(table = "mde_users") {
    const t = PgUserStore.#tables(table);
    return `CREATE TABLE IF NOT EXISTS ${t.users} (
  id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL, status text NOT NULL,
  password_hash text, session_version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS ${t.roles} (
  user_id text NOT NULL REFERENCES ${t.users} (id) ON DELETE CASCADE, role text NOT NULL,
  PRIMARY KEY (user_id, role));
CREATE TABLE IF NOT EXISTS ${t.links} (
  user_id text NOT NULL REFERENCES ${t.users} (id) ON DELETE CASCADE, entity text NOT NULL, record_id text NOT NULL,
  active boolean NOT NULL, PRIMARY KEY (user_id, entity, record_id));
CREATE INDEX IF NOT EXISTS ${t.links}_record ON ${t.links} (entity, record_id);
CREATE TABLE IF NOT EXISTS ${t.linkRoles} (
  user_id text NOT NULL, entity text NOT NULL, record_id text NOT NULL, role text NOT NULL,
  PRIMARY KEY (user_id, entity, record_id, role),
  FOREIGN KEY (user_id, entity, record_id) REFERENCES ${t.links} (user_id, entity, record_id) ON DELETE CASCADE);`;
  }

  async get(id: string) { return (await this.#read("WHERE id = $1", [id]))[0]; }

  async findByEmail(email: string) { return (await this.#read("WHERE email = $1", [email]))[0]; }

  async findByRecord(entity: string, id: string) {
    return (await this.#read(`WHERE id = (SELECT user_id FROM ${this.#t.links} WHERE entity = $1 AND record_id = $2 LIMIT 1)`, [entity, id]))[0];
  }

  async list() { return this.#read("", []); }

  async save(user: User) {
    const d = user.toData();
    const q = this.#queryable(), t = this.#t;
    try {
      await q.query(`INSERT INTO ${t.users} (id, email, name, status, password_hash, session_version, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, status = EXCLUDED.status,
          password_hash = EXCLUDED.password_hash, session_version = EXCLUDED.session_version, updated_at = EXCLUDED.updated_at`,
      [d.id, d.email, d.name, d.status, d.passwordHash ?? null, d.sessionVersion ?? 0, d.createdAt, d.updatedAt]);
    } catch (error) {
      if ((error as { code?: string })?.code === UNIQUE_VIOLATION) throw AuthError.conflict(`The email ${d.email} belongs to another user.`);
      throw error;
    }
    // Its roles and links are what the user says: replaced whole.
    await q.query(`DELETE FROM ${t.roles} WHERE user_id = $1`, [d.id]);
    for (const role of new Set(d.roles ?? [])) await q.query(`INSERT INTO ${t.roles} (user_id, role) VALUES ($1, $2)`, [d.id, role]);
    await q.query(`DELETE FROM ${t.links} WHERE user_id = $1`, [d.id]);
    for (const link of d.links ?? []) {
      await q.query(`INSERT INTO ${t.links} (user_id, entity, record_id, active) VALUES ($1, $2, $3, $4)`, [d.id, link.entity, link.id, link.active !== false]);
      for (const role of new Set(link.roles ?? [])) await q.query(`INSERT INTO ${t.linkRoles} (user_id, entity, record_id, role) VALUES ($1, $2, $3, $4)`, [d.id, link.entity, link.id, role]);
    }
  }

  async #read(where: string, values: unknown[]): Promise<User[]> {
    const q = this.#queryable(), t = this.#t;
    const { rows: users } = await q.query(`SELECT * FROM ${t.users} ${where} ORDER BY email`, values);
    if (!users.length) return [];
    const ids = users.map((u) => u.id);
    const { rows: roles } = await q.query(`SELECT user_id, role FROM ${t.roles} WHERE user_id = ANY($1) ORDER BY role`, [ids]);
    const { rows: links } = await q.query(`SELECT user_id, entity, record_id, active FROM ${t.links} WHERE user_id = ANY($1) ORDER BY entity, record_id`, [ids]);
    const { rows: linkRoles } = await q.query(`SELECT user_id, entity, record_id, role FROM ${t.linkRoles} WHERE user_id = ANY($1) ORDER BY role`, [ids]);
    return users.map((u) => new User({
      id: u.id, email: u.email, name: u.name, status: u.status,
      ...(u.password_hash ? { passwordHash: u.password_hash } : {}),
      sessionVersion: Number(u.session_version), createdAt: iso(u.created_at), updatedAt: iso(u.updated_at),
      roles: roles.filter((r) => r.user_id === u.id).map((r) => r.role),
      links: links.filter((l) => l.user_id === u.id).map((l): UserLink => ({
        entity: l.entity, id: l.record_id, active: l.active,
        roles: linkRoles.filter((r) => r.user_id === u.id && r.entity === l.entity && r.record_id === l.record_id).map((r) => r.role),
      })),
    } as UserData));
  }
}
