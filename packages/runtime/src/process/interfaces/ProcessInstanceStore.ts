import type { EventQuery } from './ProcessDefinitionStore.js';
/** Persistence port for engine execution state and pending events (including timers). */
export interface ProcessInstanceStore<TInstance = unknown, TEvent = unknown> {
  getInstance(id: string): Promise<TInstance | undefined>;
  findEvents(query: EventQuery): Promise<TEvent[]>;
}
