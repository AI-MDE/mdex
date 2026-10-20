// `do: { webhook: "<name>" }`: posts the occurrence to another system, signed. Its address and
// secret are configuration (EVENT_WEBHOOK_<NAME>_URL, EVENT_WEBHOOK_<NAME>_SECRET); a missing one stops
// the start. The signature is HMAC-SHA256 of the body under the secret, in `X-MDE-Signature:
// sha256=<hex>`, with the occurrence's id in `X-MDE-Event-Id` for the receiver's idempotency.
// Anything but a 2xx answer, or no answer in time, is a failed attempt.
import { createHmac } from "node:crypto";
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
      headers: { "Content-Type": "application/json", "X-MDE-Event-Id": occurrence.id, "X-MDE-Signature": `sha256=${signature}` },
    });
    if (!res.ok) throw new Error(`the webhook ${name} answered ${res.status}`);
  }
}
