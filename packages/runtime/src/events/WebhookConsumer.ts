// `do: { webhook: "<name>" }`: posts the occurrence to another system, signed. Its address and
// secret are configuration (EVENT_WEBHOOK_<NAME>_URL, EVENT_WEBHOOK_<NAME>_SECRET); a missing one stops
// the start. The signature is HMAC-SHA256 of the body under the secret, in `X-MDE-Signature:
// sha256=<hex>`, with the occurrence's id in `X-MDE-Event-Id` for the receiver's idempotency.
// Anything but a 2xx answer, or no answer in time, is a failed attempt, retried; a 4xx (but 408 and 429) is a
// refusal no retry will change, given up at once (DeliveryGiveUp). The X-Correlation-Id header carries the
// request that caused the occurrence.
import { createHmac } from "node:crypto";
import { DeliveryGiveUp } from "./DeliveryGiveUp.ts";
import type { Consumer } from "./Consumer.ts";
import type { Occurrence, SubscriptionDefinition } from "./types.ts";

type Setting = (name: string) => string | undefined;
const key = (name: string) => `EVENT_WEBHOOK_${name.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;

export class WebhookConsumer implements Consumer {
  readonly action = "webhook";
  readonly #setting: Setting;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor({ setting, timeoutMs = 10000, fetchImpl = fetch }: { setting: Setting; timeoutMs?: number; fetchImpl?: typeof fetch }) {
    this.#setting = setting;
    this.#timeoutMs = timeoutMs;
    this.#fetch = fetchImpl;
  }

  check(subscription: SubscriptionDefinition): string | null {
    const name = subscription.do.webhook!;
    const missing = [`${key(name)}_URL`, `${key(name)}_SECRET`].filter((k) => !this.#setting(k));
    return missing.length ? `the webhook ${name} needs ${missing.join(" and ")} in .env` : null;
  }

  async handle(occurrence: Occurrence, subscription: SubscriptionDefinition): Promise<void> {
    const name = subscription.do.webhook!;
    const body = JSON.stringify(occurrence);
    const signature = createHmac("sha256", this.#setting(`${key(name)}_SECRET`)!).update(body).digest("hex");
    const res = await this.#fetch(this.#setting(`${key(name)}_URL`)!, {
      method: "POST", body, signal: AbortSignal.timeout(this.#timeoutMs),
      headers: {
        "Content-Type": "application/json", "X-MDE-Event-Id": occurrence.id, "X-MDE-Signature": `sha256=${signature}`,
        // the request that caused it, so the receiver's logs, and its reply to our inbox, join it
        ...(occurrence.correlationId ? { "X-Correlation-Id": occurrence.correlationId } : {}),
      },
    });
    if (res.ok) return;
    // a refusal no retry will change (the request itself is wrong): given up; anything else is tried again
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) throw new DeliveryGiveUp(`the webhook ${name} refused it (${res.status})`);
    throw new Error(`the webhook ${name} answered ${res.status}`);
  }
}
