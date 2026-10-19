// PgUserStore's queries, against a stand-in for `pg` that keeps the table in memory and answers the
// four statements it sends; the SQL itself runs on a real database in an application's own tests.
import test from "node:test";
import assert from "node:assert/strict";
import { User, UserProvisioner, UserAccountMapping } from "../src/index.ts";
import { PgUserStore } from "../src/pg/index.ts";

function fakePg() {
  const rows = new Map();
  const statements = [];
  return {
    statements,
    async query(sql, values = []) {
      statements.push(sql);
      if (sql.startsWith("INSERT")) {
        const [id, email, json] = values;
        if ([...rows.values()].some((r) => r.email === email && r.id !== id)) throw Object.assign(new Error("duplicate"), { code: "23505" });
        rows.set(id, { id, email, data: JSON.parse(json) });
        return { rows: [] };
      }
      const all = [...rows.values()];
      if (sql.includes("WHERE id = $1")) return { rows: all.filter((r) => r.id === values[0]) };
      if (sql.includes("WHERE email = $1")) return { rows: all.filter((r) => r.email === values[0]) };
      if (sql.includes("@>")) {
        const [{ entity, id }] = JSON.parse(values[0]);
        return { rows: all.filter((r) => r.data.links.some((l) => l.entity === entity && l.id === id)).slice(0, 1) };
      }
      return { rows: all.sort((a, b) => a.email.localeCompare(b.email)) };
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
});

test("pg user store: the migration, and only plain table names", () => {
  assert.match(PgUserStore.migration(), /CREATE TABLE IF NOT EXISTS mde_users \(\n  id text PRIMARY KEY,\n  email text NOT NULL UNIQUE,\n  data jsonb NOT NULL\n\);/);
  assert.throws(() => new PgUserStore({ queryable: fakePg(), table: "users; drop" }), /plain table name/);
});
