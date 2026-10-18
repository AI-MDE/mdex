import type { EntityMap, SourceMap, UseCaseDefinition } from "./model-types.ts";
import type { RuleDefinition } from "./RuleDefinition.ts";
import type { PageDesign } from "./PageDesign.ts";
import type { RoleDefinition } from "./RoleDefinition.ts";
import type { Realization } from "./Realization.ts";

export interface ApplicationModel {
  entities: EntityMap;
  useCases: SourceMap<UseCaseDefinition>;
  rules: Map<string, RuleDefinition>;
  pages: Map<string, PageDesign>;
  roles: Map<string, RoleDefinition>;
  capabilities: string[];
  /** The application-wide Features (the catalog's application defaults), and which the runtime realizes. */
  features: Record<string, unknown>;
  realization: Realization;
  /** The files the model was read from, for a client that watches them. */
  files: string[];
}
