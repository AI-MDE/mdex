/**
 * A delivery's state (docs/business-events.md §4): claimed and being sent (`running`, with a lease),
 * then `delivered`, `skipped` (the subscription's `when` did not match), `failed` (to retry), or
 * `dead` (after the last attempt, or a consumer gave up), or `discarded` (an administrator set a failed or dead one
 * aside). An occurrence with no delivery for a subscription is not claimed yet.
 */
export const DeliveryStatus = {
  Running: "running",
  Delivered: "delivered",
  Skipped: "skipped",
  Failed: "failed",
  Dead: "dead",
  Discarded: "discarded",
} as const;

export type DeliveryStatusValue = (typeof DeliveryStatus)[keyof typeof DeliveryStatus];

/** Finished for good: nothing more to do for this subscription and occurrence. */
export const isFinal = (status: DeliveryStatusValue) => status === DeliveryStatus.Delivered || status === DeliveryStatus.Skipped || status === DeliveryStatus.Dead || status === DeliveryStatus.Discarded;
