// What the process engine needs from the application, and nothing more: the application's own
// operations, called as an authenticated machine principal (docs/Process_Management_Architecture.md
// §2: engine-originated business interactions use published application APIs). The engine never
// imports the application's code or writes its tables; its HTTP implementation is HttpApplicationApi.
import type { BusinessReference } from "@ai-mde/runtime";

/** A business event the application declares: what a throw event may report. */
export type ApplicationEventType = { id: string; subject: string; facts: string[]; version: number; source: string };

/** An event a process reports to the application (POST /api/business-events). */
export type ReportedEvent = { type: string; version?: number; subject: { entity: string; id: string }; data?: Record<string, unknown>; correlationId?: string; causationId?: string };

/** A work item the engine creates: a process's own (`parent` none), or a user task's (under the process's). */
export type WorkItemDraft = {
  id: string;
  type: string;
  title: string;
  parent?: string | null;
  /** `<processKey>@<version>`. */
  process: string;
  /** The BPMN element a task stands for. */
  element?: string;
  input?: Record<string, unknown> | null;
};

/** Who a task is for, as the work-items Feature's Target: a user, a role, a record. */
export type Assignee = { kind: "user" | "role" | "record"; id: string; entity?: string };

/** What a creation or a transition came to: done now, or already so (a repeat). */
export const Outcome = { Done: "done", Already: "already" } as const;
export type OutcomeValue = (typeof Outcome)[keyof typeof Outcome];

/** A work item's transitions the engine makes. */
export const WorkItemTransition = { Complete: "complete", Cancel: "cancel" } as const;
export type WorkItemTransitionValue = (typeof WorkItemTransition)[keyof typeof WorkItemTransition];

export interface ApplicationApi {
  /** Creates the work item, or answers `already` when one with its id exists. */
  createWorkItem(draft: WorkItemDraft): Promise<OutcomeValue>;
  /** Links it to a business record under `name`, unless it already links that record. */
  link(workItemId: string, name: string, ref: BusinessReference): Promise<OutcomeValue>;
  /** Assigns it (`type`: Responsible, Candidate, …), unless that assignee already has that active assignment. */
  assign(workItemId: string, type: string, assignee: Assignee): Promise<OutcomeValue>;
  /** Completes or cancels it, or answers `already` when it is no longer open. */
  transitionWorkItem(workItemId: string, transition: WorkItemTransitionValue): Promise<OutcomeValue>;
  /**
   * Runs an application operation, as a service task does: `POST /api/<entity>/<operation>`, `args`
   * as its body. `idempotencyKey` identifies the call (instance and task), so a retried call can be
   * recognised. Returns the operation's answer.
   */
  runOperation(entity: string, operation: string, args: Record<string, unknown>, options: { idempotencyKey: string }): Promise<unknown>;
  /** The work item type that binds a process (its `process` names the key), if the application has one. */
  processTypeOf?(processKey: string): Promise<string | undefined>;
  /** The business events the application declares. */
  eventTypes?(): Promise<ApplicationEventType[]>;
  /** Reports a business event a process threw; `idempotencyKey` names the throw, so a repeat records it once. */
  recordEvent?(event: ReportedEvent, options: { idempotencyKey: string }): Promise<OutcomeValue>;
}

/** An answer from the application that is not success: its status, and what it said. Only 5xx, 429 and no answer are retried. */
export class ApplicationApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown, what: string) {
    super(`${what}: the application answered ${status}${body && typeof body === "object" && "error" in body ? `: ${(body as { error: unknown }).error}` : ""}`);
    this.name = "ApplicationApiError";
    this.status = status;
    this.body = body;
  }
  get retryable(): boolean { return this.status >= 500 || this.status === 429 || this.status === 0; }
}
