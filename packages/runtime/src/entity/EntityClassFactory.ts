// Creates entity implementations and installs their Feature hooks at application startup.
// The operation engine owns execution guarantees, not construction details.
import type { EntityMap } from "../meta/model-types.ts";
import type { EntityHost } from "./EntityHost.ts";
import { EntityClass, assertBaseLifecycle } from "./EntityClass.ts";
import type { Context } from "./Context.ts";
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
      // The wrapper is installed once, after the application supplied its subclass.
      // Even an overridden CRUD method must complete the protected base lifecycle.
      for (const operation of ["create", "update", "transition", "delete"] as const) {
        const original = entityClass[operation].bind(entityClass) as (...args: any[]) => Promise<unknown>;
        (entityClass as unknown as Record<string, unknown>)[operation] = async (...args: any[]) => {
          const ctx = args[args.length - 1] as Context;
          const result = await original(...args);
          assertBaseLifecycle(ctx, operation, definition.name);
          return result;
        };
      }
      classes.set(definition.name, entityClass);
    }
    return classes;
  }
}
