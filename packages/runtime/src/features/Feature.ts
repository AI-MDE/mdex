/**
 * A runtime Feature: the runtime's realization of one of the Method's optional Features (or a
 * design word such as `unique`), by its id (method/optional-features/catalog.json).
 *
 * It takes part in an entity's life twice, both when the model loads, for each entity whose design
 * enables it, with that entity's configuration of it:
 *   - `contributions`: the attributes it adds to the entity's model (the audit fields, `version`,
 *     `deactivatedAt`), so the store, the API and the pages know them like any designed attribute;
 *   - `initHooks`: the handlers it adds to the entity's lifecycle points (`entity.addHandler`).
 * Nothing is looked up per call: the entity runs its handlers at each point, after its own hook.
 *
 * What a handler may do depends on its point (docs/runtime-application-architecture.md, Features):
 * `before…` may set the Feature's own attributes, and refuse; `validate` may only refuse;
 * `beforeQuery` may only narrow a read; `beforeDelete` may keep the record (`ctx.keep`);
 * `beforeUpdate`/`beforeTransition` may make the write conditional (`ctx.expect`).
 */
import type { EntityClass } from "../entity/EntityClass.ts";

export class Feature {
  name: string;
  constructor(name: string) {
    this.name = name;
  }

  /** The attributes this Feature adds to the entity's model, when the model loads. */
  contributions(_entity: any, _config: any = {}): { attributes?: Record<string, object> } {
    return {};
  }

  /** Adds this Feature's handlers to the entity's lifecycle points, once, when the engine loads it. */
  initHooks(_entity: EntityClass, _config: any = {}): void {}
}
