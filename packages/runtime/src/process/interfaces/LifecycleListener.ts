/** Engine lifecycle notifications, distinct from business events and BPMN messages/signals/timers. */
export type LifecycleEvent = { type: string; instanceId?: string; itemId?: string; data?: unknown };
export interface LifecycleListener {
  onEvent(event: LifecycleEvent): Promise<void>;
}
