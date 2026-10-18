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
  [key: string]: any;
}
