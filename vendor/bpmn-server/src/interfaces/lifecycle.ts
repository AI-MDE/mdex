/** Internal engine lifecycle notifications are distinct from BPMN events and business events. */
export interface ILifecycleListener {
  onEvent(event: { type: string; context: unknown; details?: unknown }): Promise<void> | void;
}
