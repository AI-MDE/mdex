import { Feature } from "./Feature.ts";
import type { EntityClass } from "../entity/EntityClass.ts";
import { LifecyclePoint } from "../entity/LifecyclePoint.ts";
import type { Context } from "../entity/Context.ts";

const source = { type: "feature", name: "audit-trail" };

export class AuditFeature extends Feature {
  constructor() {
    super("audit-trail");
  }

  contributions(_entity, config: Record<string, boolean> = {}) {
    const enabled = config.enabled !== false;
    if (!enabled) return {};

    const attributes: Record<string, { type: string; readOnly: boolean; source: typeof source; purpose: string }> = {};
    if (config.created !== false) {
      attributes.createdAt = {
        type: "datetime",
        readOnly: true,
        source,
        purpose: "audit"
      };
    }
    if (config.createdBy !== false) {
      attributes.createdBy = {
        type: "string",
        readOnly: true,
        source,
        purpose: "audit"
      };
    }
    if (config.updated !== false) {
      attributes.updatedAt = {
        type: "datetime",
        readOnly: true,
        source,
        purpose: "audit"
      };
    }
    if (config.updatedBy !== false) {
      attributes.updatedBy = {
        type: "string",
        readOnly: true,
        source,
        purpose: "audit"
      };
    }
    return { attributes };
  }

  // After the entity's own hook, so the audit fields are the runtime's, never set by a hook or the caller.
  initHooks(entity: EntityClass, config: Record<string, boolean> = {}) {
    if (config.enabled === false) return;
    const now = () => new Date().toISOString();
    const updated = (record: Record<string, unknown>, ctx: Context) => {
      if (config.updated !== false) record.updatedAt = now();
      if (config.updatedBy !== false) record.updatedBy = ctx.principal.id;
    };
    entity.addHandler(LifecyclePoint.BeforeCreate, (record: Record<string, unknown>, ctx: Context) => {
      if (config.created !== false) record.createdAt = now();
      if (config.createdBy !== false) record.createdBy = ctx.principal.id;
      updated(record, ctx);
    });
    entity.addHandler(LifecyclePoint.BeforeUpdate, updated);
    entity.addHandler(LifecyclePoint.BeforeTransition, updated);
  }
}
