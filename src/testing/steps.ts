// The generic steps an application's scenarios are written in. They know only the model: entities,
// attributes, relationships, roles, rules. So every application on the runtime can use them, and a
// scenario reads in the business's terms:
//
//   Given these Employees exist:                      (records, as the system, before the action)
//     | fullName  | startDate  |
//     | Maya Chen | 2026-01-01 |
//   When the projectCoordinator creates a ProjectAssignment:     (one row; through the API, as that role)
//     | assigns   | belongsTo | startDate  | endDate    | allocationPercent |
//     | Maya Chen | Rollout   | 2026-03-01 | 2026-03-31 | 60                |
//   When the hrAdministrator updates the Employee "Maya Chen":   (one row: the attributes to change)
//   When the hrAdministrator deletes the Employee "Maya Chen"
//   When the peopleManager runs approve on the PerformanceReview "…"
//   Then it is accepted
//   Then it is refused by rule assignment-commitment     (or: refused 409 by rule …, refused as forbidden, refused 400)
//   Then the Employee "Maya Chen" has:                    (one row: attribute → expected value)
//   Then there are 2 ProjectAssignments
//
// A table's columns are attribute or relationship names, or their titles. A reference's value is the
// referenced record's label (its display attributes) or its id. A role is its id or its title.
import type { World } from "./world.ts";
import { rowsOf, type Step } from "./gherkin.ts";

export type StepDefinition = { pattern: RegExp; run: (world: World, match: RegExpMatchArray, step: Step) => Promise<void> };

const one = (step: Step) => {
  const rows = rowsOf(step.table);
  if (rows.length !== 1) throw new Error(`"${step.text}" needs a table with one row, under its header`);
  return rows[0];
};

export const STEPS: StepDefinition[] = [
  {
    pattern: /^these (.+?) exists?:?$/i,
    run: async (w, m, step) => {
      const entity = w.entity(m[1]);
      for (const row of rowsOf(step.table)) await w.seed(entity, row);
    },
  },
  {
    pattern: /^the (.+?) creates an? (.+?):?$/i,
    run: async (w, m, step) => { const entity = w.entity(m[2]); await w.call(m[1], "POST", `/api/${entity}`, await w.values(entity, one(step))); },
  },
  {
    pattern: /^the (.+?) updates the (.+?) "(.+)":?$/i,
    run: async (w, m, step) => { const entity = w.entity(m[2]); const id = await w.idOf(entity, m[3]); await w.call(m[1], "PATCH", `/api/${entity}/${encodeURIComponent(id)}`, await w.values(entity, one(step))); },
  },
  {
    pattern: /^the (.+?) deletes the (.+?) "(.+)"$/i,
    run: async (w, m) => { const entity = w.entity(m[2]); const id = await w.idOf(entity, m[3]); await w.call(m[1], "DELETE", `/api/${entity}/${encodeURIComponent(id)}`); },
  },
  {
    pattern: /^the (.+?) runs (\w+) on the (.+?) "(.+)":?$/i,
    run: async (w, m, step) => {
      const entity = w.entity(m[3]); const id = await w.idOf(entity, m[4]);
      const data = step.table ? await w.values(entity, one(step)) : {};
      await w.call(m[1], "POST", `/api/${entity}/${m[2]}`, { id, data });
    },
  },
  {
    pattern: /^it is accepted$/i,
    run: async (w) => {
      const r = w.last();
      if (r.status >= 300) throw new Error(`expected it to be accepted, but it was refused ${r.status} ${r.body?.code ?? ""}${r.body?.rule ? ` by rule ${r.body.rule}` : ""}: ${r.body?.message ?? ""}`);
    },
  },
  {
    pattern: /^it is refused(?: (\d{3}))?(?: as (forbidden|not found|a conflict|a duplicate|invalid))?(?: by rule ([\w-]+))?$/i,
    run: async (w, m) => {
      const r = w.last();
      const named: Record<string, number> = { forbidden: 403, "not found": 404, "a conflict": 409, "a duplicate": 409, invalid: 400 };
      const status = m[1] ? Number(m[1]) : m[2] ? named[m[2].toLowerCase()] : undefined;
      const problems: string[] = [];
      if (r.status < 400) problems.push(`it was accepted (${r.status})`);
      if (status && r.status !== status) problems.push(`status ${r.status}, not ${status}`);
      if (m[3] && r.body?.rule !== m[3]) problems.push(`refused by ${r.body?.rule ? `rule ${r.body.rule}` : "no rule"}, not rule ${m[3]}`);
      if (problems.length) throw new Error(`expected a refusal${status ? ` ${status}` : ""}${m[3] ? ` by rule ${m[3]}` : ""}: ${problems.join("; ")}${r.body?.message ? ` (${r.body.message})` : ""}`);
    },
  },
  {
    pattern: /^the (.+?) "(.+)" has:?$/i,
    run: async (w, m, step) => {
      const entity = w.entity(m[1]);
      const record = await w.find(entity, m[2]);
      const expected = await w.values(entity, one(step));
      const wrong = Object.entries(expected).filter(([k, v]) => String(record[k] ?? "") !== String(v ?? ""));
      if (wrong.length) throw new Error(wrong.map(([k, v]) => `${k} is ${JSON.stringify(record[k])}, not ${JSON.stringify(v)}`).join("; "));
    },
  },
  {
    pattern: /^there (?:is|are) (\d+) (.+)$/i,
    run: async (w, m) => {
      const entity = w.entity(m[2]);
      const count = (await w.store.all(entity)).length;
      if (count !== Number(m[1])) throw new Error(`there are ${count} ${entity} records, not ${m[1]}`);
    },
  },
];
