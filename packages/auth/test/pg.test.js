// PgUserStore's queries, against a stand-in for `pg` that keeps its four tables in memory and answers
// the statements it sends; the SQL itself runs on a real database in the runtime's PostgreSQL tests.
import test from "node:test";
import assert from "node:assert/strict";
import { User, UserProvisioner, UserAccountMapping } from "../src/index.ts";
import { PgUserStore } from "../src/pg/index.ts";

function fakePg() {
  const users = new Map(), roles = [], links = [], linkRoles = [];
  const statements = [];
  const by = (id) => (r) => r.user_id === id;
  return {
    statements,
    async query(sql, values = []) {
      statements.push(sql);
      if (sql.startsWith("INSERT INTO mde_users (")) {
        const [id, email, name, status, password_hash, session_version, created_at, updated_at] = values;
        if ([...users.values()].some((r) => r.email === email && r.id !== id)) throw Object.assign(new Error("duplicate"), { code: "23505" });
        users.set(id, { id, email, name, status, password_hash, session_version, created_at: users.get(id)?.created_at ?? created_at, updated_at });
        return { rows: [] };
      }
      const remove = (list, id) => { for (let i = list.length - 1; i >= 0; i--) if (list[i].user_id === id) list.splice(i, 1); };
      if (sql.startsWith("DELETE FROM mde_users_roles")) { remove(roles, values[0]); return { rows: [] }; }
      if (sql.startsWith("DELETE FROM mde_users_links")) { remove(links, values[0]); remove(linkRoles, values[0]); return { rows: [] }; }
      if (sql.startsWith("INSERT INTO mde_users_roles")) { roles.push({ user_id: values[0], role: values[1] }); return { rows: [] }; }
      if (sql.startsWith("INSERT INTO mde_users_links")) { links.push({ user_id: values[0], entity: values[1], record_id: values[2], active: values[3] }); return { rows: [] }; }
      if (sql.startsWith("INSERT INTO mde_users_link_roles")) { linkRoles.push({ user_id: values[0], entity: values[1], record_id: values[2], role: values[3] }); return { rows: [] }; }
      if (sql.includes("FROM mde_users_roles")) return { rows: roles.filter((r) => values[0].includes(r.user_id)) };
      if (sql.includes("FROM mde_users_link_roles")) return { rows: linkRoles.filter((r) => values[0].includes(r.user_id)) };
      if (sql.includes("FROM mde_users_links WHERE user_id")) return { rows: links.filter((r) => values[0].includes(r.user_id)) };
      const all = [...users.values()].sort((a, b) => a.email.localeCompare(b.email));
      if (sql.includes("WHERE id = (SELECT user_id FROM mde_users_links")) {
        const link = links.find((l) => l.entity === values[0] && l.record_id === values[1]);
        return { rows: link ? all.filter((r) => r.id === link.user_id) : [] };
      }
      if (sql.includes("WHERE id = $1")) return { rows: all.filter((r) => r.id === values[0]) };
      if (sql.includes("WHERE email = $1")) return { rows: all.filter((r) => r.email === values[0]) };
      return { rows: all };
    },
  };
}

test("pg user store: saves, finds by id, email and record, and refuses a taken email", async () => {
  const pg = fakePg();
  const store = new PgUserStore({ queryable: pg });
  const mapping = new UserAccountMapping({ entity: "Employee", config: { email: "email", name: "fullName", roles: ["employee"] } });
  const user = await new UserProvisioner(store).recordSaved(mapping, { id: "e1", fullName: "Maya Chen", email: "maya@example.com" });
  assert.equal((await store.get(user.id)).name, "Maya Chen");
  assert.equal((await store.findByEmail("maya@example.com")).id, user.id);
  assert.equal((await store.findByRecord("Employee", "e1")).id, user.id);
  assert.equal(await store.findByRecord("Employee", "e2"), undefined);
  await assert.rejects(store.save(User.create({ email: "maya@example.com" })), (e) => e.status === 409);
  assert.equal((await store.list()).length, 1);
  const read = await store.get(user.id);
  assert.deepEqual(read.toData().roles, user.toData().roles, "the user's own roles, from their table");
  assert.deepEqual(read.toData().links.map((l) => [l.entity, l.id, l.roles]), [["Employee", "e1", ["employee"]]], "a link and its roles, from theirs");
});

test("pg user store: the migration, and only plain table names", () => {
  const ddl = PgUserStore.migration();
  for (const table of ["mde_users", "mde_users_roles", "mde_users_links", "mde_users_link_roles"]) assert.match(ddl, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
  assert.doesNotMatch(ddl, /jsonb/, "relational: no JSON column");
  assert.throws(() => new PgUserStore({ queryable: fakePg(), table: "users; drop" }), /plain table name/);
});
