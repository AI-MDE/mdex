/** Persistence port for published BPMN definitions and declared event handlers. */
export interface ProcessDefinitionStore<TDefinition = unknown, TEvent = unknown> {
  getDefinition(key: string, version?: string): Promise<TDefinition | undefined>;
  findEvents(query: EventQuery): Promise<TEvent[]>;
}
export type EventQuery = Record<string, unknown>;
