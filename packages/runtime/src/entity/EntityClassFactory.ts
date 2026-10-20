// Creates entity implementations and installs their Feature hooks at application startup.
// The operation engine owns execution guarantees, not construction details.
import type { EntityMap } from "../meta/model-types.ts";
import type { EntityHost } from "./EntityHost.ts";
import { EntityClass } from "./EntityClass.ts";
import { FunctionModuleEntityClass } from "./FunctionModuleEntityClass.ts";
import { ContributedClasses } from "../work/ContributedClasses.ts";
import type { FeatureRegistry } from "../features/FeatureRegistry.ts";

export interface EntityClassFactory {
  create(host: EntityHost, entities: EntityMap, features: FeatureRegistry): Map<string, EntityClass>;
}

export class DefaultEntityClassFactory implements EntityClassFactory {
  create(host: EntityHost, entities: EntityMap, features: FeatureRegistry): Map<string, EntityClass> {
    const classes = new Map<string, EntityClass>();
    const supplied = (entities as EntityMap & { entityClasses?: Map<string, unknown> }).entityClasses ?? new Map();
    for (const definition of entities.values()) {
      const given = supplied.get(definition.name);
      const provided = ContributedClasses.classFor(definition);
      const entityClass = EntityClass.isEntityClass(given) ? new given(host, definition)
        : given && typeof given === "object" ? new FunctionModuleEntityClass(host, definition, given as Record<string, unknown>)
        : provided ? new provided(host, definition)
        : new EntityClass(host, definition);
      features.install(entityClass);
      classes.set(definition.name, entityClass);
    }
    return classes;
  }
}
