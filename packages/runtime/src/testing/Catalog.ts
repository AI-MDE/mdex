// A project's catalogs, as OWF keeps them: features.yml says WHAT it does (a feature each: its area, what it does,
// where it is coded, documented and tested); rules.yml says HOW it behaves, one rule each, and the tests that prove it.
// A test names the rule it proves in its title: `@holds:<id>` (the rule holds) and `@never:<id>` (what the rule forbids
// doesn't happen); `@rule:` stays an application's business rule (the Method's tag). The catalogs are checked by a test of the project's own (validate through tests, no command of its
// own), so `npm test` fails on a broken reference, a rule that holds with no test, or a test naming no rule.
//
//   new Catalog(root, { testDirs: ["packages/runtime/test"] }).problems()  -> [] when all is well
//
// The files are YAML of a fixed, small shape, read by CatalogYaml (no YAML package): `areas:` a map of id: title, and
// `features:` / `rules:` lists of maps, each value "a quoted string", a plain one, or a list [a, b].
import fs from "node:fs";
import path from "node:path";

type Value = string | string[];
type Entry = Record<string, Value>;
export type CatalogFile = { areas: Record<string, string>; items: Entry[] };

/** A rule's status: it holds (its tests pass), is a decision to make (the code does otherwise today), or is open. */
export const RuleStatus = { Holds: "holds", Decision: "decision", Open: "open" } as const;
export type RuleStatus = (typeof RuleStatus)[keyof typeof RuleStatus];

/** The small YAML the catalogs are written in: refused, with the line, when it is anything else. */
export class CatalogYaml {
  static parse(text: string, file: string, listKey: string): CatalogFile {
    const areas: Record<string, string> = {}, items: Entry[] = [];
    let section: string | null = null, item: Entry | null = null;
    const fail = (n: number, why: string): never => { throw new Error(`${file}:${n + 1}: ${why}`); };
    text.replace(/\r\n/g, "\n").split("\n").forEach((line, n) => {
      if (!line.trim() || /^\s*#/.test(line)) return;
      const top = line.match(/^([A-Za-z][\w-]*):\s*$/);
      if (top) { section = top[1]; item = null; return; }
      if (section === "areas") {
        const m = line.match(/^ {2}([\w-]+):\s*(.+)$/) ?? fail(n, "an area is `  id: its title`");
        areas[m[1]] = CatalogYaml.#scalar(m[2], n, fail) as string;
        return;
      }
      if (section !== listKey) fail(n, `a line outside areas: and ${listKey}:`);
      const start = line.match(/^ {2}- ([\w-]+):\s*(.*)$/), more = line.match(/^ {4}([\w-]+):\s*(.*)$/);
      if (start) { item = { [start[1]]: CatalogYaml.#scalar(start[2], n, fail) }; items.push(item); return; }
      if (more && item) { item[more[1]] = CatalogYaml.#scalar(more[2], n, fail); return; }
      fail(n, "an entry is `  - id: …` then `    key: value` lines");
    });
    return { areas, items };
  }

  /** "quoted" (JSON), [a, "b, c"] (a list), or plain text. */
  static #scalar(raw: string, n: number, fail: (n: number, why: string) => never): Value {
    const v = raw.trim();
    if (v.startsWith('"')) { try { return JSON.parse(v); } catch { return fail(n, `not a quoted string: ${v}`); } }
    if (v.startsWith("[")) {
      if (!v.endsWith("]")) fail(n, `a list ends with ]: ${v}`);
      const out: string[] = [];
      for (const m of v.slice(1, -1).matchAll(/\s*("(?:[^"\\]|\\.)*"|[^,]+)\s*(?:,|$)/g)) if (m[1].trim()) out.push(m[1].startsWith('"') ? JSON.parse(m[1]) : m[1].trim());
      return out;
    }
    return v;
  }
}

/** The catalogs of a project, checked against its files and its tests. */
export class Catalog {
  readonly root: string;
  readonly features: CatalogFile;
  readonly rules: CatalogFile;
  readonly #testDirs: string[];

  constructor(root: string, { features = "features.yml", rules = "rules.yml", testDirs = [] }: { features?: string; rules?: string; testDirs?: string[] } = {}) {
    this.root = root;
    this.features = CatalogYaml.parse(fs.readFileSync(path.join(root, features), "utf8"), features, "features");
    this.rules = CatalogYaml.parse(fs.readFileSync(path.join(root, rules), "utf8"), rules, "rules");
    this.#testDirs = testDirs;
  }

  /** Every problem, one sentence each; none: []. */
  problems(): string[] {
    const out: string[] = [];
    const list = (v: Value | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
    const exists = (p: string) => fs.existsSync(path.join(this.root, p.split("#")[0]));
    const featureIds = new Set<string>(), ruleIds = new Set<string>();
    for (const f of this.features.items) {
      const id = String(f.id ?? "");
      if (!id) { out.push(`features.yml: an entry with no id`); continue; }
      if (featureIds.has(id)) out.push(`features.yml: ${id} twice`);
      featureIds.add(id);
      for (const k of ["area", "name", "what"]) if (!f[k]) out.push(`features.yml: ${id} has no ${k}`);
      if (f.area && !this.features.areas[String(f.area)]) out.push(`features.yml: ${id}'s area ${f.area} is not among its areas`);
      if (!list(f.tests).length) out.push(`features.yml: ${id} names no tests`);
      for (const k of ["code", "docs", "tests"]) for (const p of list(f[k])) if (!exists(p)) out.push(`features.yml: ${id}'s ${k} ${p} is not there`);
    }
    // the tags the tests carry, by rule: it holds (@holds) and its never (@never)
    const tagged = { holds: new Map<string, string[]>(), never: new Map<string, string[]>() };
    for (const file of this.#testFiles()) {
      const text = fs.readFileSync(file, "utf8");
      for (const m of text.matchAll(/@(holds|never):([a-z0-9][\w-]*)/g)) {
        const map = tagged[m[1] as "holds" | "never"];
        map.set(m[2], [...(map.get(m[2]) ?? []), path.relative(this.root, file)]);
      }
    }
    for (const r of this.rules.items) {
      const id = String(r.id ?? "");
      if (!id) { out.push(`rules.yml: an entry with no id`); continue; }
      if (ruleIds.has(id)) out.push(`rules.yml: ${id} twice`);
      ruleIds.add(id);
      for (const k of ["area", "rule", "status"]) if (!r[k]) out.push(`rules.yml: ${id} has no ${k}`);
      if (r.area && !this.rules.areas[String(r.area)]) out.push(`rules.yml: ${id}'s area ${r.area} is not among its areas`);
      if (r.status && !Object.values<string>(RuleStatus).includes(String(r.status))) out.push(`rules.yml: ${id}'s status ${r.status} is not ${Object.values(RuleStatus).join(", ")}`);
      for (const f of list(r.feature)) if (!featureIds.has(f)) out.push(`rules.yml: ${id} belongs to ${f}, not a feature in features.yml`);
      if (r.status === RuleStatus.Holds && !tagged.holds.has(id)) out.push(`rules.yml: ${id} holds, but no test proves it (@holds:${id} in a test's title)`);
      if (r.status === RuleStatus.Holds && r.never && !tagged.never.has(id)) out.push(`rules.yml: ${id} says never, but no test shows it doesn't happen (@never:${id})`);
    }
    for (const [kind, map] of Object.entries(tagged)) for (const [id, files] of map) if (!ruleIds.has(id)) out.push(`${files[0]}: @${kind}:${id} names no rule in rules.yml`);
    return out;
  }

  #testFiles(): string[] {
    const out: string[] = [];
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (d.name === "node_modules" || d.name === "fixtures") continue;
        const p = path.join(dir, d.name);
        if (d.isDirectory()) walk(p); else if (/\.test\.(m?js|ts)$/.test(d.name)) out.push(p);
      }
    };
    for (const d of this.#testDirs) walk(path.join(this.root, d));
    return out;
  }
}
