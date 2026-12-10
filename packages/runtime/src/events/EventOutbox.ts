// Where occurrences are kept, and their delivery state (docs/business-events.md §4): the outbox,
// append-only, written in the transaction of the change that produced it; the subscriptions; the
// deliveries, written only by the dispatcher; and every attempt.
import type { Occurrence, Delivery, Attempt, SubscriptionState } from "./types.ts";
import type { DeliveryStatusValue } from "./DeliveryStatus.ts";

export type OccurrenceQuery = { type?: string; subjectEntity?: string; subjectId?: string; correlationId?: string; afterSeq?: number; limit?: number };

/** A claimed delivery, with its occurrence. */
export type Claimed = { delivery: Delivery; occurrence: Occurrence };

export type ClaimRequest = {
  subscriptionId: string; types: string[]; fromSeq: number; sender: string;
  leaseSeconds: number; limit: number; settleMs: number; now: Date;
};

export type Finish = {
  subscriptionId: string; eventId: string; sender: string; status: DeliveryStatusValue;
  startedAt: string; error?: string; nextAttemptAt?: string | null; now: Date;
};

export interface EventOutbox {
  /** Appends an occurrence (never changed after); its `seq`. */
  append(occurrence: Occurrence): Promise<number>;
  occurrence(id: string): Promise<Occurrence | undefined>;
  /** Newest first. */
  occurrences(query?: OccurrenceQuery): Promise<Occurrence[]>;
  /** The last `seq` given; 0 when none. */
  lastSeq(): Promise<number>;

  subscription(id: string): Promise<SubscriptionState | undefined>;
  subscriptionStates(): Promise<SubscriptionState[]>;
  putSubscription(state: SubscriptionState): Promise<void>;

  /**
   * Claims a subscription's due deliveries, as `running` for `sender` until its lease ends: never
   * tried, failed and due again, or running with an expired lease; the earliest per subject only,
   * and none while an earlier one of the same subject is running or failed. One sender per delivery.
   */
  claim(request: ClaimRequest): Promise<Claimed[]>;
  /** Writes the outcome, only while `sender` still holds the delivery; the attempt is recorded either way. */
  finish(finish: Finish): Promise<boolean>;
  deliveries(subscriptionId?: string): Promise<Delivery[]>;
  attempts(subscriptionId: string, eventId: string): Promise<Attempt[]>;
  /** A dead delivery made due again (an administrator's retry). */
  retry(subscriptionId: string, eventId: string, now: Date): Promise<boolean>;
  /** A failed or dead delivery set aside for good (an administrator's discard): `discarded`, never tried again. */
  discard(subscriptionId: string, eventId: string, now: Date): Promise<boolean>;
}
