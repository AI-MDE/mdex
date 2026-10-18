// What an application's scenarios cover, measured against its model (method/features/testing:
// gherkin-traceability, test-scenarios, ui-design operation-coverage, end-to-end-tests):
//   operations  every operation of every entity's design, performed through the API by a passing scenario
//   use cases   every use case, proven by a passing scenario tagged with it, which performs the
//               operations the use case invokes
//   rules       every business rule: a passing scenario tagged @rule:<id> where it is refused (by
//               that rule), and one where its operation is accepted
//   pages       every page, used by a passing browser scenario (@e2e @page:<page>): measured by
//               the browser layer
// It counts what the scenarios did (the API calls the runner recorded), not only what their tags
// claim; a tag naming nothing in the model, or an operation the scenario never performed, is reported.
import type { ApplicationModel } from "../meta/ApplicationModel.ts";

/** One API call a scenario made: the design's operation it performed, and how it ended. */
export type Performed = { entity: string; operation: string; status: number; rule?: string };
export type ScenarioOutcome = { uri: string; line: number; name: string; tags: string[]; passed: boolean; performed: Performed[]; browser?: boolean; pages?: string[] };

const lower = (s: string) => s.toLowerCase();
// A tag names an entity and an operation in any spelling: @project-assignment.create, @ProjectAssignment.create.
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const accepted = (p: Performed) => p.status < 300;

/** The design's operation an API call performed: create, read, update, delete, or the operation it names (a transition by its design name). */
export function designOperation(model: ApplicationModel, entity: string, method: string, segment?: string): string {
  if (method === "GET") return "read";
  if (method === "PATCH") return "update";
  if (method === "DELETE") return "delete";
  if (!segment) return "create";
  const designed = Object.keys((model.entities.get(entity) as any)?.design?.operations ?? {});
  // A transition split by target state (closeCompleted) is its design operation (close).
  return designed.find((op) => op === segment) ?? designed.find((op) => segment.startsWith(op) && /^[A-Z]/.test(segment.slice(op.length))) ?? segment;
}

export function measureCoverage(model: ApplicationModel, scenarios: ScenarioOutcome[]) {
  const passing = scenarios.filter((s) => s.passed);
  const problems: string[] = [];

  // Every tag must name something the model has.
  const entities = new Map([...model.entities.keys()].map((n) => [squash(n), n]));
  const useCaseIds = new Set([...model.useCases.values()].map((u: any) => u.id));
  for (const s of scenarios) for (const tag of s.tags) {
    const t = tag.replace(/^@/, "");
    const op = t.match(/^([A-Za-z][\w-]*)\.([A-Za-z][\w-]*)$/);
    const where = `${s.uri}:${s.line}`;
    if (op) {
      const entity = entities.get(squash(op[1]));
      const ops = entity ? Object.keys((model.entities.get(entity) as any)?.design?.operations ?? {}) : [];
      if (!entity) problems.push(`${where}: @${t} names no entity`);
      else if (!ops.some((o) => squash(o) === squash(op[2]))) problems.push(`${where}: @${t}: ${entity} has no operation ${op[2]}`);
      else if (s.passed && !s.performed.some((p) => p.entity === entity && squash(p.operation) === squash(op[2]))) problems.push(`${where}: tagged @${t}, but the scenario never performed it`);
    } else if (t.startsWith("rule:")) { if (!model.rules.has(t.slice(5))) problems.push(`${where}: @${t} names no rule`); }
    else if (t.startsWith("page:")) { if (!model.pages.has(t.slice(5))) problems.push(`${where}: @${t} names no page`); }
    else if (t.startsWith("feature:") || ["e2e", "refusal", "storage"].includes(t)) { /* the Method's other tags */ }
    else if (!useCaseIds.has(t)) problems.push(`${where}: @${t} names no use case, operation, rule, or page`);
  }

  // Operations: performed through the API, accepted, by a passing scenario.
  const operations = [...model.entities].flatMap(([name, e]: [string, any]) => Object.keys(e.design?.operations ?? {}).map((op) => ({ entity: name, operation: op })));
  const done = (entity: string, op: string) => passing.some((s) => s.performed.some((p) => p.entity === entity && p.operation === op && accepted(p)));
  const opsCovered = operations.filter((o) => done(o.entity, o.operation));

  // Use cases: tagged, and the operations it invokes performed in its scenarios.
  const useCases = [...model.useCases.values()].map((u: any) => {
    const tagged = passing.filter((s) => s.tags.includes(`@${u.id}`));
    const invoked = (u.operations as { entity: string; operation: string }[]).map((o) => `${o.entity}.${o.operation}`);
    const missing = invoked.filter((ref) => { const [entity, op] = ref.split("."); return !tagged.some((s) => s.performed.some((p) => p.entity === entity && lower(p.operation) === lower(op) && accepted(p))); });
    return { id: u.id, title: u.title, proven: tagged.length > 0 && missing.length === 0, scenarios: tagged.length, missing };
  });

  // Rules: refused by the rule, and held, in passing scenarios tagged with it. A code rule with no
  // method is the application's own code: still to be proven, the same way.
  const rules = [...model.rules.values()].map((r) => {
    const tagged = passing.filter((s) => s.tags.includes(`@rule:${r.id}`));
    const refused = tagged.some((s) => s.performed.some((p) => p.rule === r.id && p.status >= 400));
    const held = tagged.some((s) => s.performed.some(accepted));
    return { id: r.id, refused, held, proven: refused && held };
  });

  // Pages: by browser scenarios only.
  const browserRan = scenarios.some((s) => s.browser);
  const pages = [...model.pages.keys()].map((id) => ({ id, used: passing.some((s) => s.browser && (s.pages ?? []).includes(id)) }));

  return {
    operations: { total: operations.length, covered: opsCovered.length, missing: operations.filter((o) => !opsCovered.includes(o)).map((o) => `${o.entity}.${o.operation}`) },
    useCases: { total: useCases.length, proven: useCases.filter((u) => u.proven).length, missing: useCases.filter((u) => !u.proven).map((u) => u.scenarios ? `${u.id} (not performed: ${u.missing.join(", ")})` : `${u.id} (no scenario)`) },
    rules: { total: rules.length, proven: rules.filter((r) => r.proven).length, missing: rules.filter((r) => !r.proven).map((r) => `${r.id} (${[!r.refused && "no refusal by it", !r.held && "no case where it holds"].filter(Boolean).join(", ")})`) },
    pages: browserRan
      ? { total: pages.length, used: pages.filter((p) => p.used).length, missing: pages.filter((p) => !p.used).map((p) => p.id) }
      : { total: pages.length, used: 0, missing: [] as string[], notMeasured: "no browser scenarios ran (@e2e)" },
    problems,
  };
}

export type Coverage = ReturnType<typeof measureCoverage>;
