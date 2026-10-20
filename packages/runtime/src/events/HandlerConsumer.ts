// `do: { handler: "<method>" }`: the application's own code, a method of its handler (its
// Application), called `(occurrence, subscription)`. Missing, it stops the start.
import type { Consumer } from "./Consumer.ts";
import type { Occurrence, SubscriptionDefinition } from "./types.ts";

export class HandlerConsumer implements Consumer {
  readonly action = "handler";
  readonly #target: object;

  constructor(target: object) {
    this.#target = target;
  }

  check(subscription: SubscriptionDefinition): string | null {
    const name = subscription.do.handler!;
    return typeof (this.#target as Record<string, unknown>)[name] === "function" ? null : `the handler ${name} is not a method of the application`;
  }

  async handle(occurrence: Occurrence, subscription: SubscriptionDefinition): Promise<void> {
    const method = (this.#target as Record<string, (o: Occurrence, s: SubscriptionDefinition) => unknown>)[subscription.do.handler!];
    await method.call(this.#target, occurrence, subscription);
  }
}
