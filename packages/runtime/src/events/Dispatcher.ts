// Delivers each active subscription's due occurrences (docs/business-events.md §5): claims a batch
// (running, with a lease, committed before anything is sent), checks the subscription's `when` on the
// facts, hands each to its consumer, and finishes it (delivered, skipped, failed with a backoff, or
// dead after the last attempt), recording every attempt. Woken after each commit that recorded
// occurrences, and on a timer, so what a crash left running is picked up again.
import { whenHolds } from "../meta/conditions.ts";
import type { EventOutbox } from "./EventOutbox.ts";
import type { Subscriptions, ActiveSubscription } from "./Subscriptions.ts";
import type { Occurrence } from "./types.ts";
import { DeliveryStatus } from "./DeliveryStatus.ts";
import { DeliveryGiveUp } from "./DeliveryGiveUp.ts";

/** Seconds before the next attempt, by attempts made: 1 min, 5 min, 30 min, 2 h, then 6 h. */
const BACKOFF = [60, 300, 1800, 7200, 21600];

export type DispatchOptions = {
  sender: string; leaseSeconds?: number; maxAttempts?: number; batch?: number; settleMs?: number;
  log?: { warn(m: string): void; error(m: string): void };
  now?: () => Date;
};

export type DrainResult = { delivered: number; skipped: number; failed: number; dead: number };

export class Dispatcher {
  readonly #outbox: EventOutbox;
  readonly #subscriptions: Subscriptions;
  readonly #options: Required<Omit<DispatchOptions, "log">> & Pick<DispatchOptions, "log">;
  #draining: Promise<DrainResult> | null = null;
  #again = false;
  #timer: NodeJS.Timeout | null = null;

  constructor(outbox: EventOutbox, subscriptions: Subscriptions, options: DispatchOptions) {
    this.#outbox = outbox;
    this.#subscriptions = subscriptions;
    this.#options = { leaseSeconds: 60, maxAttempts: 8, batch: 20, settleMs: 1000, now: () => new Date(), ...options };
  }

  /** Delivers what is due now, until nothing is; one drain at a time (a wake during one runs another after it). */
  drain(): Promise<DrainResult> {
    if (this.#draining) { this.#again = true; return this.#draining; }
    this.#draining = (async () => {
      const total: DrainResult = { delivered: 0, skipped: 0, failed: 0, dead: 0 };
      try {
        do {
          this.#again = false;
          for (const subscription of this.#subscriptions.active) {
            for (;;) {
              const done = await this.#deliverBatch(subscription);
              for (const k of Object.keys(total) as (keyof DrainResult)[]) total[k] += done[k];
              // Until nothing is due: delivering one may release the next of its subject.
              if (done.claimed === 0) break;
            }
          }
        } while (this.#again);
      } finally { this.#draining = null; }
      return total;
    })();
    return this.#draining;
  }

  /** After a commit that recorded occurrences: a drain soon (they are settled first). */
  wake(): void {
    setTimeout(() => { void this.drain().catch((e) => this.#options.log?.error(`event delivery failed: ${(e as Error).message}`)); }, this.#options.settleMs + 10).unref?.();
  }

  /** Drains now and every `intervalSeconds`, until stopped. */
  start(intervalSeconds = 30): void {
    this.stop();
    const tick = () => { void this.drain().catch((e) => this.#options.log?.error(`event delivery failed: ${(e as Error).message}`)); };
    tick();
    this.#timer = setInterval(tick, intervalSeconds * 1000);
    this.#timer.unref?.();
  }

  stop(): void { if (this.#timer) { clearInterval(this.#timer); this.#timer = null; } }

  async #deliverBatch({ definition, consumer, fromSeq }: ActiveSubscription) {
    const { sender, leaseSeconds, batch, settleMs, maxAttempts, now } = this.#options;
    const claimed = await this.#outbox.claim({ subscriptionId: definition.id, types: definition.on, fromSeq, sender, leaseSeconds, limit: batch, settleMs, now: now() });
    const done = { claimed: claimed.length, delivered: 0, skipped: 0, failed: 0, dead: 0 };
    for (const { delivery, occurrence } of claimed) {
      const startedAt = now().toISOString();
      const finish = (status: typeof DeliveryStatus[keyof typeof DeliveryStatus], error?: string, nextAttemptAt?: string | null) =>
        this.#outbox.finish({ subscriptionId: definition.id, eventId: occurrence.id, sender, status, startedAt, error, nextAttemptAt, now: now() });
      if (definition.when && !whenHolds(definition.when as never, Dispatcher.#factsOf(occurrence), `subscription ${definition.id}`)) {
        await finish(DeliveryStatus.Skipped);
        done.skipped++;
        continue;
      }
      try {
        await consumer.handle(occurrence, definition);
        await finish(DeliveryStatus.Delivered);
        done.delivered++;
      } catch (error) {
        const message = (error as Error).message;
        if (DeliveryGiveUp.is(error)) {
          // a refusal no retry will change: dead now (OWF's OutboxGiveUp)
          await finish(DeliveryStatus.Dead, `gave up: ${message}`);
          this.#options.log?.error(`subscription ${definition.id}: ${occurrence.type} ${occurrence.id} is dead, its consumer gave up: ${message}`);
          done.dead++;
        } else if (delivery.attempts >= maxAttempts) {
          await finish(DeliveryStatus.Dead, message);
          this.#options.log?.error(`subscription ${definition.id}: ${occurrence.type} ${occurrence.id} is dead after ${delivery.attempts} attempts: ${message}`);
          done.dead++;
        } else {
          const wait = BACKOFF[Math.min(delivery.attempts - 1, BACKOFF.length - 1)];
          await finish(DeliveryStatus.Failed, message, new Date(now().getTime() + wait * 1000).toISOString());
          this.#options.log?.warn(`subscription ${definition.id}: ${occurrence.type} ${occurrence.id} failed (attempt ${delivery.attempts}): ${message}`);
          done.failed++;
        }
      }
    }
    return done;
  }

  /** The facts a subscription's `when` reads: a reference by its id. */
  static #factsOf(occurrence: Occurrence) {
    return Object.fromEntries(Object.entries(occurrence.data).map(([k, v]) => [k, v && typeof v === "object" && "id" in (v as object) ? (v as { id: unknown }).id : v]));
  }
}
