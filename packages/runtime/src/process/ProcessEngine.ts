// Stable MDE-owned port. A BPMN library is an adapter, never an application dependency.
// Business data is read/written only through the application's authorized API.
export type BusinessReference = { entity: string; id: string };
export type ProcessCaller = { principalId: string; correlationId?: string; idempotencyKey?: string };
export type ProcessStart = {
  processKey: string;
  definitionVersion?: string;
  workItemId?: string;
  businessRefs?: Record<string, BusinessReference>;
  input?: Record<string, unknown>;
};
export type ProcessInstance = {
  instanceId: string;
  workItemId: string;
  processKey: string;
  definitionVersion: string;
  status: string;
};
export type ProcessMessage = {
  messageKey: string;
  correlation: Record<string, string>;
  businessRefs?: Record<string, BusinessReference>;
  payload?: Record<string, unknown>;
};
export type ProcessSignal = { signalKey: string; payload?: Record<string, unknown>; scope?: string };
export type ProcessDefinition = { processKey: string; version: string; bpmnXml: string };

/** Adapter conformance must preserve idempotency, authorization and version pinning. */
export interface ProcessEngine {
  start(request: ProcessStart, caller: ProcessCaller): Promise<ProcessInstance>;
  get(instanceId: string, caller: ProcessCaller): Promise<ProcessInstance | undefined>;
  cancel(instanceId: string, caller: ProcessCaller): Promise<void>;
  message(request: ProcessMessage, caller: ProcessCaller): Promise<string[]>;
  signal(request: ProcessSignal, caller: ProcessCaller): Promise<void>;
  deploy(definition: ProcessDefinition, caller: ProcessCaller): Promise<void>;
  close?(): Promise<void>;
}
