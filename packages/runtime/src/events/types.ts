// The data business events pass around (docs/business-events.md): what the design declares, an
// occurrence as recorded, and a delivery's state.
import type { Rec } from "../entity/types.ts";
import type { DeliveryStatusValue } from "./DeliveryStatus.ts";

/** What happened: the contract of a business event, from the design's `events`. */
export type EventDefinition = {
  id: string;
  title: string;
  subject: string;
  /** `Entity.operation`, or `use-case:<id>`. */
  on: string[];
  raisedBy?: "detected" | "code";
  when?: Record<string, unknown>;
  changed?: string[];
  facts: string[];
  version: number;
  source?: "internal" | "external";
  means?: string;
  realizes?: string;
  capability?: string;
};

/** What happens next: one reaction, from the design's `subscriptions`. */
export type SubscriptionDefinition = {
  id: string;
  on: string[];
  when?: Record<string, unknown>;
  do: { notify?: string; process?: Rec; case?: Rec; webhook?: string; handler?: string };
  from?: "now" | "start";
  active?: boolean;
  title?: string;
  realizes?: string;
  capability?: string;
};

/** One time an event happened, as recorded in the outbox: never changed. */
export type Occurrence = {
  id: string;
  /** Its place in the outbox, given when it is appended. */
  seq?: number;
  type: string;
  version: number;
  source: string;
  subject: { entity: string; id: string; label?: string };
  occurredAt: string;
  recordedAt: string;
  actor: { id: string; name: string } | null;
  correlationId?: string;
  causationId: string;
  transactionId?: string;
  /** The declared facts; a reference as `{ id, label }`. */
  data: Rec;
};

/** An event a method raised by name (`ctx.events.record`), recorded with the transaction. */
export type Raised = { type: string; entity: string; operation: string; record: Rec; facts?: Rec };

/** One occurrence handed to one subscription: written by the dispatcher, never on the occurrence. */
export type Delivery = {
  subscriptionId: string;
  eventId: string;
  seq: number;
  subjectEntity: string;
  subjectId: string;
  status: DeliveryStatusValue;
  attempts: number;
  claimedBy?: string | null;
  leaseUntil?: string | null;
  nextAttemptAt?: string | null;
  lastError?: string | null;
  deliveredAt?: string | null;
  /** When an administrator set it aside (`discarded`). */
  discardedAt?: string | null;
};

/** Every attempt, kept: a failure is never only the last error on its delivery. */
export type Attempt = {
  subscriptionId: string;
  eventId: string;
  attempt: number;
  claimedBy: string;
  startedAt: string;
  endedAt: string;
  outcome: DeliveryStatusValue;
  error?: string;
};

/** A subscription's row: where it begins in the outbox, and whether it is active. */
export type SubscriptionState = { id: string; source: string; types: string[]; fromSeq: number; active: boolean; createdAt: string };
