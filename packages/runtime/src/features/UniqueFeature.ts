import { Feature } from "./Feature.ts";
import { duplicate } from "../engine/errors.ts";
import type { EntityClass } from "../entity/EntityClass.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";

const blank = (value: unknown) => value == null || value === "";

/**
 * unique (a design word): each set of columns holds no two records with the same values. The
 * columns are the design's (`{ "columns": [["employee_number"]] }`), matched to the attributes
 * stored in them; a set with a blank value is not compared.
 */
export class UniqueFeature extends Feature {
  constructor() { super("unique"); }
  initHooks(entity: EntityClass, config: any = {}) {
    entity.addHandler(LifecyclePoint.Validate, (record: Rec, ctx: Context) => this.#check(entity.entity, record, ctx, config));
  }
  async #check(entity: any, record: Rec, ctx: Context, config: any) {
    const byColumn = (column: string) => Object.keys(entity.attributes || {}).find((a) => (entity.attributes[a].column ?? a) === column) ?? column;
    const key = entity.key || "id";
    for (const columns of config.columns || []) {
      const attributes = [].concat(columns).map(byColumn);
      if (attributes.some((a) => blank(record[a]))) continue;
      // The records with the same values, found by the store (not by reading every record).
      const same = await ctx.tx.where(entity.name, Object.fromEntries(attributes.map((a: string) => [a, record[a]])));
      if (same.some((r: any) => String(r[key]) !== String(record[key]))) {
        throw duplicate(`Another ${entity.title || entity.name} already has this ${attributes.map((a) => entity.attributes[a]?.label || a).join(" and ")}.`);
      }
    }
  }
}
