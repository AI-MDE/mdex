import type { EntityMap, SourceMap, UseCaseDefinition } from "./model-types.ts";
import type { RuleDefinition } from "./RuleDefinition.ts";
import type { PageDesign } from "./PageDesign.ts";
import type { RoleDefinition } from "./RoleDefinition.ts";
import type { Realization } from "./Realization.ts";
import type { EventDefinition, SubscriptionDefinition } from "../events/types.ts";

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
  /** The business events the capabilities produce, and their reactions, by id (docs/business-events.md §2). */
  events: Record<string, Omit<EventDefinition, "id">>;
  subscriptions: Record<string, Omit<SubscriptionDefinition, "id">>;
  /** The files the model was read from, for a client that watches them. */
  files: string[];
  /** Loaded with OnModelError.LeaveOut (the runtime's start, but in production): the design's faults, each with the part it left out. */
  designProblems?: string[];
}
