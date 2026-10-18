export interface RuleDefinition {
  id: string; capability: string; realizes: string; title: string; text: string; entity: string;
  kind: "precondition" | "constraint" | "unique" | "code"; when?: Record<string, unknown>; forbid?: Record<string, unknown>;
  attributes?: string[]; method?: string; message: string;
}
