// What the adapter keeps on an engine instance, under its data's `_mde`: the process work item, the
// definition it runs, its business references, who started it and the keys of the start. The engine
// saves it with the instance, so a restored instance knows all of it.
import { createHash, randomUUID } from "node:crypto";
import { ProcessStatus } from "@ai-mde/runtime";
import type { BusinessReference, ProcessInstance } from "@ai-mde/runtime";

export const MARK = "_mde";

export type ProcessMark = {
  processKey: string;
  definitionVersion: string;
  workItemId: string;
  businessRefs: Record<string, BusinessReference>;
  startedBy: string;
  correlationId?: string;
  idempotencyKey?: string;
};

/** The engine's statuses, as the port names them. */
const STATUS: Record<string, string> = { running: ProcessStatus.Running, wait: ProcessStatus.Running, end: ProcessStatus.Completed, terminated: ProcessStatus.Cancelled };

export class ProcessRecord {
  /** The mark of an instance's data, or null for an instance the adapter did not start. */
  static markOf(data: unknown): ProcessMark | null {
    const mark = data && typeof data === "object" ? (data as Record<string, unknown>)[MARK] : null;
    return mark && typeof mark === "object" ? mark as ProcessMark : null;
  }

  /** The instance's data without the mark: what its tasks and services are given. */
  static businessData(data: unknown): Record<string, unknown> {
    if (!data || typeof data !== "object") return {};
    const { [MARK]: _mark, ...rest } = data as Record<string, unknown>;
    return rest;
  }

  /** The port's view of an engine instance (as stored: `{ id, status, data }`). */
  static view(instance: { id: string; status: string; data: unknown }): ProcessInstance {
    const mark = ProcessRecord.markOf(instance.data);
    return {
      instanceId: instance.id,
      workItemId: mark?.workItemId ?? "",
      processKey: mark?.processKey ?? "",
      definitionVersion: mark?.definitionVersion ?? "",
      status: STATUS[instance.status] ?? instance.status,
    };
  }

  /**
   * The process work item's id: derived from the start's idempotency key, so a repeated start
   * names the same work item; a new one otherwise. A UUID either way, as the work item's key is.
   */
  static workItemIdFor(idempotencyKey?: string): string {
    if (!idempotencyKey) return randomUUID();
    const h = createHash("sha256").update("mde-process-start:" + idempotencyKey).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }
}
