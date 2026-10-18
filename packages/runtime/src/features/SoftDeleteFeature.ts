import { Feature } from "./Feature.ts";
import type { EntityClass } from "../entity/EntityClass.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import type { Context } from "../entity/Context.ts";
import type { Query } from "../entity/Query.ts";
import type { Rec } from "../entity/types.ts";

const blank = (value: unknown) => value == null || value === "";
const source = (name: string) => ({ type: "feature", name });

/** soft-delete: delete marks the record deactivated, with the time; lists leave it out; reads by id still see it. */
export class SoftDeleteFeature extends Feature {
  constructor() { super("soft-delete"); }
  contributions(_entity: any, config: any = {}) {
    return { attributes: { [config.field || "deactivatedAt"]: { type: "datetime", readOnly: true, source: source(this.name), purpose: "soft-delete" } } };
  }
  initHooks(entity: EntityClass, config: any = {}) {
    const field = config.field || "deactivatedAt";
    entity.addHandler(LifecyclePoint.BeforeQuery, (query: Query) => { if (query.kind === "list") query.where((record) => blank(record[field])); });
    entity.addHandler(LifecyclePoint.BeforeDelete, (_current: Rec, ctx: Context) => ctx.keep({ [field]: new Date().toISOString() }));
  }
}
