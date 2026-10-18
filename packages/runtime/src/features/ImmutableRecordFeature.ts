import { Feature } from "./Feature.ts";
import { RuntimeError } from "../engine/errors.ts";
import type { EntityClass } from "../entity/EntityClass.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";

/** immutable-record: records are only inserted and read. */
export class ImmutableRecordFeature extends Feature {
  constructor() { super("immutable-record"); }
  #refuse(what: string): never { throw new RuntimeError(409, `This record cannot be ${what} once it is written.`, [], { code: "immutable" }); }
  initHooks(entity: EntityClass) {
    entity.addHandler(LifecyclePoint.BeforeUpdate, () => this.#refuse("changed"));
    entity.addHandler(LifecyclePoint.BeforeTransition, () => this.#refuse("changed"));
    entity.addHandler(LifecyclePoint.BeforeDelete, () => this.#refuse("deleted"));
  }
}
