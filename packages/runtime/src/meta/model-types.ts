// Contracts for the runtime's extensible authored model (published as @omnibuilder/runtime/model-types).
// Individual feature payloads remain open while identity, source locations, and schema sections are
// explicit. Each interface is in its own file; the maps of them are here.
import type { EntityDefinition } from "./EntityDefinition.ts";

export type { ModelField } from "./ModelField.ts";
export type { EntityDefinition } from "./EntityDefinition.ts";
export type { PageDefinition } from "./PageDefinition.ts";
export type { UseCaseDefinition } from "./UseCaseDefinition.ts";

export type SourceMap<T> = Map<string, T> & { sourceFiles: Map<string, string> };
export type EntityMap = SourceMap<EntityDefinition> & { entityClasses: Map<string, unknown> };
