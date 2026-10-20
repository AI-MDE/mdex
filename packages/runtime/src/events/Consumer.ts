// What reacts to an occurrence, for one kind of action (`do`): a notification, the process engine, a
// case, a webhook, the application's own handler (docs/business-events.md §6). Every consumer is
// idempotent by the occurrence's id: delivery is at least once.
import type { Occurrence, SubscriptionDefinition } from "./types.ts";

export interface Consumer {
  /** The action this consumer carries out: `handler`, `webhook`, … */
  readonly action: string;
  /** Whether it can carry out this subscription (its handler exists, its webhook is configured); why not. */
  check(subscription: SubscriptionDefinition): string | null;
  /** Handles one occurrence; a throw is a failed attempt, retried. */
  handle(occurrence: Occurrence, subscription: SubscriptionDefinition): Promise<void>;
}
