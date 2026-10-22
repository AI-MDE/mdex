// Stable MDE-owned port. A BPMN library is an adapter, never an application dependency
// (docs/Process_Management_Architecture.md; the BPMN Server adapter is @ai-mde/process-bpmn).
// Business data is read/written only through the application's authorized API.
export type BusinessReference = { entity: string; id: string };
/** Who asks: the principal the adapter acts for, and the keys that make a request traceable and safe to repeat. */
export type ProcessCaller = { principalId: string; correlationId?: string; idempotencyKey?: string };
export type ProcessStart = {
  processKey: string;
  /** The deployed version to run; the latest when absent. A running instance stays on the version it started with. */
  definitionVersion?: string;
  /** The work item the process runs on (case-work.md); the adapter creates one when absent. */
  workItemId?: string;
  /** What the process is about, by name: the process work item's named links. */
  businessRefs?: Record<string, BusinessReference>;
  input?: Record<string, unknown>;
};
/** Where an instance is: running (or waiting on people, messages, timers), completed, or cancelled. */
export const ProcessStatus = { Running: "running", Completed: "completed", Cancelled: "cancelled" } as const;
export type ProcessStatusValue = (typeof ProcessStatus)[keyof typeof ProcessStatus];
export type ProcessInstance = {
  instanceId: string;
  workItemId: string;
  processKey: string;
  definitionVersion: string;
  status: ProcessStatusValue | string;
};
export type ProcessMessage = {
  messageKey: string;
  /** Which instances the message is for: business reference names to ids (`{ claim: "C-1" }`), or `instanceId` / `workItemId`. */
  correlation: Record<string, string>;
  businessRefs?: Record<string, BusinessReference>;
  payload?: Record<string, unknown>;
};
export type ProcessSignal = { signalKey: string; payload?: Record<string, unknown>; scope?: string };
export type ProcessDefinition = { processKey: string; version: string; bpmnXml: string };
export type ProcessDefinitionSummary = { processKey: string; latest: string; versions: { version: string; deployedAt: string }[] };
/** A user task's completion: the task's work item (its id is the task's), and what it was completed with. */
export type ProcessTaskCompletion = { taskId: string; output?: Record<string, unknown> };
/** `advanced`: the instance moved on; false when the task had already been completed (a repeat) or is no process task. */
export type ProcessTaskCompleted = { advanced: boolean; instanceId?: string };

/** Adapter conformance must preserve idempotency, authorization and version pinning. */
export interface ProcessEngine {
  start(request: ProcessStart, caller: ProcessCaller): Promise<ProcessInstance>;
  get(instanceId: string, caller: ProcessCaller): Promise<ProcessInstance | undefined>;
  cancel(instanceId: string, caller: ProcessCaller): Promise<void>;
  message(request: ProcessMessage, caller: ProcessCaller): Promise<string[]>;
  signal(request: ProcessSignal, caller: ProcessCaller): Promise<void>;
  deploy(definition: ProcessDefinition, caller: ProcessCaller): Promise<void>;
  /** Advances the instance past a user task its work item's completion finished; a repeat is not an error (`advanced: false`). */
  completeTask(request: ProcessTaskCompletion, caller: ProcessCaller): Promise<ProcessTaskCompleted>;
  /** The deployed processes, each with its versions (oldest first) and the latest. */
  definitions?(): Promise<ProcessDefinitionSummary[]>;
  close?(): Promise<void>;
}
