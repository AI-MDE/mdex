import { Feature } from "./Feature.ts";
import { conflict } from "../engine/errors.ts";
import type { EntityClass } from "../entity/EntityClass.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import type { Context } from "../entity/Context.ts";
import type { Rec } from "../entity/types.ts";

const source = (name: string) => ({ type: "feature", name });

/** optimistic-concurrency: a write carries the version it read; a stale one is refused, and nothing is written. */
export class OptimisticConcurrencyFeature extends Feature {
  constructor() { super("optimistic-concurrency"); }
  contributions(_entity: any, config: any = {}) {
    return { attributes: { [config.versionField || "version"]: { type: "number", generated: true, source: source(this.name), purpose: "concurrency" } } };
  }
  // The write is made only if the stored version is still the one the writer read: the one the
  // client sent, else the one the engine read. The store compares and writes in one step (for
  // PostgreSQL, UPDATE ... WHERE version = $n), so two writers from one version cannot both succeed.
  initHooks(entity: EntityClass, config: any = {}) {
    const field = config.versionField || "version";
    entity.addHandler(LifecyclePoint.BeforeCreate, (record: Rec) => { record[field] = 1; });
    const conditional = (patch: Rec) => (record: Rec, ctx: Context) => {
      const current = ctx.current ?? {};
      const read = field in patch ? Number(patch[field]) : Number(current[field] ?? 1);
      if (read !== Number(current[field] ?? 1)) throw conflict("This record was changed by someone else since you read it: refresh it and try again.");
      record[field] = read + 1;
      ctx.expect(field, current[field] ?? 1);
    };
    entity.addHandler(LifecyclePoint.BeforeUpdate, (record: Rec, ctx: Context) => conditional(ctx.input)(record, ctx));
    entity.addHandler(LifecyclePoint.BeforeTransition, (record: Rec, ctx: Context) => conditional({})(record, ctx));
  }
}
