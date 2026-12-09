// What an entity's enabled Features contribute to it at load time (src/features/: audit adds its
// createdAt, createdBy, ... attributes). Shared by the model loader and the requirement readers.
import { featureRegistry } from "../features/FeatureRegistry.ts";

export function applyFeatureContributions(entity, registry = featureRegistry) {
  for (const { feature, config } of registry.enabledFor(entity)) {
    const contributions = feature.contributions(entity, config) || {};
    for (const [name, spec] of Object.entries(contributions.attributes || {})) {
      const existing = entity.attributes?.[name];
      if (existing && !(existing.source?.type === "feature" && existing.source?.name === feature.name)) {
        // The design names the Feature's own attribute (a `version` the requirements list, beside
        // optimistic-concurrency): of the same type, it is that attribute, the Feature's, keeping the
        // design's label, column and description. Of another type it is a different thing by the same name.
        if (existing.source || existing.type !== (spec as { type?: string }).type) {
          throw new Error(`Feature "${feature.name}" cannot contribute ${entity.name}.${name}: the design has ${name} as ${existing.source ? `the Feature ${existing.source.name}'s` : `a ${existing.type}`}, not the Feature's ${(spec as { type?: string }).type}. Rename one of them, or give the Feature another field.`);
        }
        const { label, column, description } = existing;
        entity.attributes[name] = { ...spec, ...(label ? { label } : {}), ...(column ? { column } : {}), ...(description ? { description } : {}) };
        continue;
      }
      entity.attributes[name] = spec;
    }
  }
  return entity;
}
