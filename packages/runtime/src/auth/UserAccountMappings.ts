// The user-account Feature of each entity that applies it, as @omnibuilder/auth's UserAccountMapping:
// the design's configuration, with what only the runtime can evaluate given to it — the `active`
// condition (a rule's `when`, in the design's conditions) and, when the entity applies soft delete,
// a deactivated record being inactive; and the record's label for its user's name.
import { UserAccountMapping, type UserAccountConfig } from "@omnibuilder/auth";
import type { EntityDefinition } from "../meta/model-types.ts";
import { whenHolds } from "../meta/conditions.ts";

export const USER_ACCOUNT = "user-account";

type Config = UserAccountConfig & { enabled?: boolean; active?: Record<string, any> };
type Rec = Record<string, unknown>;
const blank = (value: unknown) => value == null || value === "";

export class UserAccountMappings {
  /** The mapping for an entity, given its Feature configuration. */
  static of(entity: EntityDefinition, config: Config): UserAccountMapping {
    const softDelete = entity.features?.["soft-delete"] as boolean | { enabled?: boolean; field?: string } | undefined;
    const deactivatedField = softDelete === true ? "deactivatedAt"
      : softDelete && softDelete.enabled !== false ? softDelete.field || "deactivatedAt" : undefined;
    const display = ([] as string[]).concat((entity.display as string | string[]) || "name");
    return new UserAccountMapping({
      entity: entity.name,
      key: entity.key || "id",
      config,
      isActive: (record: Rec) => (!deactivatedField || blank(record[deactivatedField]))
        && (!config.active || whenHolds(config.active, record, `${entity.name}.${USER_ACCOUNT}.active`)),
      label: (record: Rec) => display.map((f) => record[f]).filter((v) => !blank(v)).join(" "),
    });
  }

  /** Every entity's mapping, for the entities whose design enables the Feature. */
  static all(entities: Map<string, EntityDefinition>): UserAccountMapping[] {
    return [...entities.values()].flatMap((entity) => {
      const config = entity.features?.[USER_ACCOUNT] as Config | boolean | undefined;
      if (!config || config === true || config.enabled === false) return [];
      return [UserAccountMappings.of(entity, config)];
    });
  }
}
