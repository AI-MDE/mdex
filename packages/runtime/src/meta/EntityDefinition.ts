import type { ModelField } from "./ModelField.ts";

export interface EntityDefinition {
  name: string; type: string; key?: string; tags?: string[];
  attributes?: Record<string, ModelField>;
  relationships?: Record<string, ModelField>;
  operations?: Record<string, ModelField>;
  rules?: Record<string, ModelField>;
  transitions?: Record<string, ModelField>;
  states?: { initial?: string; values?: string[] | Record<string, { terminal?: boolean }> };
  features?: Record<string, ModelField | boolean>;
  /** A concept an optional Feature contributes (work-items' WorkItem): the Feature, the Method version it was compiled at, and the parameters the capability applied it with. */
  provider?: { feature: string; version: string; options?: Record<string, unknown> };
  [key: string]: any;
}
