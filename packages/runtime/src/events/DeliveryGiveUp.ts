/**
 * A consumer's refusal that no retry will change (mde specs/design/framework/inbox-outbox-policies.md §1, OWF's
 * `OutboxGiveUp`): the delivery is dead at once, not after the last attempt. A webhook gives up on a 4xx answer
 * (but 408 and 429, which may pass later).
 */
export class DeliveryGiveUp extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryGiveUp";
  }

  /** Whether an error is one: by its name too, so a consumer's own copy of the package is recognised. */
  static is(error: unknown): boolean {
    return error instanceof DeliveryGiveUp || (error as { name?: unknown } | null)?.name === "DeliveryGiveUp";
  }
}
