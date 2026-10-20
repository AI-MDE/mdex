// The design's rules, and how each kind is evaluated. A rule is designed once in the application, on
// the entity it is evaluated on; an operation of another entity may enforce it too (an employee's
// new dates must not strand their assignments). Its kind says how it is evaluated:
//   precondition  its `when` must hold, for the operations that enforce it
//   constraint    on every change: when its `when` holds (always, without one), none of its `forbid` may
//   unique        on every change: no other record has the same values of its `attributes`
//   code          an Entity Class method (`method`) decides, for the operations that enforce it;
//                 a `code` rule with no method does not load (meta/load.ts), so none is skipped
// A broken rule refuses with what the operation's design gives for it (`refusals`), naming the rule.
import type { EntityDefinition, ModelField } from "../meta/model-types.ts";
import { whenHolds, conditionHolds } from "../meta/conditions.ts";
import { ruleBroken, RuntimeError } from "./errors.ts";
import { logLine } from "../services/logging.js";
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";
import type { RuleHost } from "./RuleHost.ts";

const blank = (value: unknown) => value == null || value === "";
const where = (e: EntityDefinition, name: string) => `${e.name}.${name}`;
const keyOf = (e: EntityDefinition) => e.key || "id";

type Found = { owner: EntityDefinition; rule: ModelField };

export class RuleBook {
  readonly #host: RuleHost;
  #index?: Map<string, Found>;

  constructor(host: RuleHost) {
    this.#host = host;
  }

  #rulesById() {
    return this.#index ??= new Map([...this.#host.entities.values()].flatMap((owner) =>
      Object.entries(owner.rules ?? {}).map(([id, rule]) => [id, { owner, rule }] as [string, Found])));
  }

  kindOf(rule: ModelField) { return rule.kind ?? (rule.forbid ? "constraint" : "precondition"); }

  #refusalFor(e: EntityDefinition, operation: string | undefined, id: string, rule: ModelField) {
    return (operation && e.operations?.[operation]?.refusals?.[id])
      ?? (this.kindOf(rule) === "unique" ? { status: 409, code: "duplicate" } : { status: 422, code: "business-rule" });
  }

  /** The reason a rule refuses the record, or null when it holds. */
  async #broken(id: string, owner: EntityDefinition, rule: ModelField, record: Rec, e: EntityDefinition, ctx: Context): Promise<string | null> {
    const message = rule.message || rule.description || id;
    switch (this.kindOf(rule)) {
      case "precondition": return rule.when && !whenHolds(rule.when, record, where(owner, id)) ? message : null;
      case "constraint": {
        if (rule.when && !whenHolds(rule.when, record, where(owner, id))) return null;
        for (const [field, condition] of Object.entries(rule.forbid ?? {})) {
          const outcome = conditionHolds(record, field, condition as never);
          if (!outcome.supported) throw new Error(`Unsupported rule condition: ${where(owner, id)}.${field} ${outcome.name}`);
          if (outcome.holds) return message;
        }
        return null;
      }
      case "unique": {
        const attributes: string[] = rule.attributes ?? [];
        if (e !== owner || attributes.some((a) => blank(record[a]))) return null;
        const same = await this.#host.find(owner.name, Object.fromEntries(attributes.map((a) => [a, record[a]])));
        return same.some((r) => String(r[keyOf(owner)]) !== String(record[keyOf(owner)])) ? message : null;
      }
      case "code":
      case "method": {
        if (!rule.method) throw new Error(`Rule ${where(owner, id)} is a code rule with no method`);
        const input = { ...ctx.input, ...(await this.resolveNeeds(e, rule.needs, record)) };
        try {
          const outcome = await this.#host.callRule(owner.name, rule.method, record, ctx.derive({ entity: e.name, input }));
          if (outcome === undefined || outcome === true) return null;
          if (outcome === false) return message;
          const { passed, message: said } = outcome as { passed?: boolean; message?: string };
          return passed ? null : (said || message);
        } catch (error) {
          // `this.refuse(message)` in the method: the rule is broken, with that message.
          // (By its name too: an application's Entity Class may come from another copy of the runtime's module.)
          const refusal = error instanceof RuntimeError || (error as Error)?.name === "RuntimeError";
          if (refusal && !(error as RuntimeError).rule && (error as RuntimeError).code === "business-rule") return (error as Error).message;
          throw error;
        }
      }
      default: throw new Error(`Rule ${where(owner, id)} has an unknown kind: ${rule.kind}`);
    }
  }

  /** The rules an operation (or transition) enforces, by id, on `record`. */
  async check(e: EntityDefinition, record: Rec, ids: string[] = [], ctx: Context) {
    for (const id of ids) {
      const found = this.#rulesById().get(id);
      if (!found) throw new Error(`Unknown rule: ${where(e, id)}`);
      const reason = await this.#broken(id, found.owner, found.rule, record, e, ctx);
      logLine("engine", `rule ${id} (${this.kindOf(found.rule)}) on ${e.name}.${ctx.operation}: ${reason ? "broken" : "holds"}`, "debug");
      if (reason) throw ruleBroken(id, reason, this.#refusalFor(e, ctx.operation, id, found.rule));
    }
  }

  /** Constraints and uniqueness: they hold on every change of the entity's records. */
  async checkConstraints(e: EntityDefinition, record: Rec, ctx: Context) {
    for (const [id, rule] of Object.entries(e.rules ?? {})) {
      if (!["constraint", "unique"].includes(this.kindOf(rule))) continue;
      const reason = await this.#broken(id, e, rule, record, e, ctx);
      logLine("engine", `rule ${id} (${this.kindOf(rule)}) on ${e.name}.${ctx.operation}: ${reason ? "broken" : "holds"}`, "debug");
      if (reason) throw ruleBroken(id, reason, this.#refusalFor(e, ctx.operation, id, rule));
    }
  }

  /** The related records a rule or an operation says it needs, by relationship. */
  async resolveNeeds(e: EntityDefinition, needs: string[] = [], record: Rec) {
    const resolved: Rec = {};
    for (const name of needs) {
      const relationship = e.relationships?.[name];
      if (!relationship) throw new Error(`Unknown relationship: ${where(e, name)}`);
      resolved[name] = await this.#host.find(relationship.entity, { [relationship.foreignKey]: record[keyOf(e)] });
    }
    return resolved;
  }
}
