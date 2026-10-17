// The generic steps scenarios are written in. Each is one phrase, driven by the model, so it serves
// every entity of every application. A scenario tagged @e2e runs the same phrases in a browser
// (./browser.ts); otherwise they go through the API. `mdex-scenarios --steps` prints the phrases.
// An application adds its own in app/tests/steps.mjs, tried before these.
import type { World } from "./world.ts";
import { rowsOf, type Step } from "./gherkin.ts";
import * as ui from "./browser.ts";

export type StepDefinition = { phrase: string; pattern: RegExp; run: (world: World, match: RegExpMatchArray, step: Step) => Promise<void> };

const one = (step: Step) => {
  const rows = rowsOf(step.table);
  if (rows.length !== 1) throw new Error(`"${step.text}" needs a table with one row, under its header`);
  return rows[0];
};
const refusalStatus: Record<string, number> = { forbidden: 403, "not found": 404, "a conflict": 409, "a duplicate": 409, invalid: 400 };

export const STEPS: StepDefinition[] = [
  {
    phrase: 'these <Entities> exist:   (table; made as the system)',
    pattern: /^these (.+?) exists?:?$/i,
    run: async (w, m, step) => { const entity = w.entity(m[1]); for (const row of rowsOf(step.table)) await w.seed(entity, row); },
  },
  {
    phrase: 'the <role> creates a <Entity>:   (one-row table)',
    pattern: /^the (.+?) creates an? (.+?):?$/i,
    run: async (w, m, step) => {
      const entity = w.entity(m[2]);
      if (w.ui) return ui.perform(w, m[1], `${entity}.create`, one(step));
      await w.call(m[1], "POST", `/api/${entity}`, await w.values(entity, one(step)));
    },
  },
  {
    phrase: 'the <role> updates the <Entity> "<label>":   (one-row table)',
    pattern: /^the (.+?) updates the (.+?) "(.+)":?$/i,
    run: async (w, m, step) => {
      const entity = w.entity(m[2]);
      if (w.ui) return ui.perform(w, m[1], `${entity}.update`, one(step), m[3]);
      await w.call(m[1], "PATCH", `/api/${entity}/${encodeURIComponent(await w.idOf(entity, m[3]))}`, await w.values(entity, one(step)));
    },
  },
  {
    phrase: 'the <role> deletes the <Entity> "<label>"',
    pattern: /^the (.+?) deletes the (.+?) "(.+)"$/i,
    run: async (w, m) => {
      const entity = w.entity(m[2]);
      if (w.ui) return ui.perform(w, m[1], `${entity}.delete`, {}, m[3]);
      await w.call(m[1], "DELETE", `/api/${entity}/${encodeURIComponent(await w.idOf(entity, m[3]))}`);
    },
  },
  {
    phrase: 'the <role> runs <operation> on the <Entity> "<label>"   (optional one-row table)',
    pattern: /^the (.+?) runs (\w+) on the (.+?) "(.+)":?$/i,
    run: async (w, m, step) => {
      const entity = w.entity(m[3]);
      const data = step.table ? one(step) : {};
      if (w.ui) return ui.perform(w, m[1], `${entity}.${m[2]}`, data, m[4]);
      await w.call(m[1], "POST", `/api/${entity}/${m[2]}`, { id: await w.idOf(entity, m[4]), data: await w.values(entity, data) });
    },
  },
  {
    phrase: 'the <role> lists the <Entities>',
    pattern: /^the (.+?) lists the (.+)$/i,
    run: async (w, m) => {
      const entity = w.entity(m[2]);
      if (w.ui) return ui.openFor(w, m[1], `${entity}.read`, "list");
      await w.call(m[1], "GET", `/api/${entity}`);
    },
  },
  {
    phrase: 'the <role> opens the <Entity> "<label>"',
    pattern: /^the (.+?) opens the (.+?) "(.+)"$/i,
    run: async (w, m) => {
      const entity = w.entity(m[2]);
      if (w.ui) return ui.openFor(w, m[1], `${entity}.read`, "detail", m[3]);
      await w.call(m[1], "GET", `/api/${entity}/${encodeURIComponent(await w.idOf(entity, m[3]))}`);
    },
  },
  {
    phrase: 'they see <n> <Entities>   (after lists)',
    pattern: /^they see (\d+) (.+?)$/i,
    run: async (w, m) => {
      if (w.ui) return ui.seeRows(w, Number(m[1]));
      const r = w.last();
      const n = Array.isArray(r.body) ? r.body.length : r.status < 300 && r.body ? 1 : 0;
      if (n !== Number(m[1])) throw new Error(`they see ${n} ${w.entity(m[2])} record${n === 1 ? "" : "s"}, not ${m[1]}`);
    },
  },
  {
    phrase: 'they see "<text>"   (browser)',
    pattern: /^they see "(.+)"$/i,
    run: async (w, m) => ui.seeText(w, m[1]),
  },
  {
    phrase: 'it is accepted',
    pattern: /^it is accepted$/i,
    run: async (w) => {
      const r = w.last();
      if (r.status >= 300) throw new Error(`expected it to be accepted, but it was refused ${r.status} ${r.body?.code ?? ""}${r.body?.rule ? ` by rule ${r.body.rule}` : ""}: ${r.body?.message ?? ""}`);
      if (w.ui) await ui.noAlert(w);
    },
  },
  {
    phrase: 'it is refused [<status>] [as forbidden|not found|a conflict|a duplicate|invalid] [by rule <id>]',
    pattern: /^it is refused(?: (\d{3}))?(?: as (forbidden|not found|a conflict|a duplicate|invalid))?(?: by rule ([\w-]+))?$/i,
    run: async (w, m) => {
      const r = w.last();
      const status = m[1] ? Number(m[1]) : m[2] ? refusalStatus[m[2].toLowerCase()] : undefined;
      const problems: string[] = [];
      if (r.status < 400) problems.push(`it was accepted (${r.status})`);
      if (status && r.status !== status) problems.push(`status ${r.status}, not ${status}`);
      if (m[3] && r.body?.rule !== m[3]) problems.push(`refused by ${r.body?.rule ? `rule ${r.body.rule}` : "no rule"}, not rule ${m[3]}`);
      if (problems.length) throw new Error(`expected a refusal${status ? ` ${status}` : ""}${m[3] ? ` by rule ${m[3]}` : ""}: ${problems.join("; ")}${r.body?.message ? ` (${r.body.message})` : ""}`);
      if (w.ui) await ui.seeAlert(w, r.body?.message);
    },
  },
  {
    phrase: 'the <Entity> "<label>" has:   (one-row table; read from the store)',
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
    phrase: 'there are <n> <Entities>   (read from the store)',
    pattern: /^there (?:is|are) (\d+) (.+)$/i,
    run: async (w, m) => {
      const entity = w.entity(m[2]);
      const count = (await w.store.all(entity)).length;
      if (count !== Number(m[1])) throw new Error(`there are ${count} ${entity} records, not ${m[1]}`);
    },
  },
];
