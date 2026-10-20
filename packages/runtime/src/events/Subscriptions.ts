// The subscriptions (docs/business-events.md §5): the design's, and those a component registers at
// run time (the process engine, for the messages its definitions wait for), each with its consumer.
// When the application starts, each gets its row in the outbox: a new one begins at the current end
// (or at the start, `from: start`); one already there keeps its place and its delivery state.
import type { EventOutbox } from "./EventOutbox.ts";
import type { Consumer } from "./Consumer.ts";
import type { SubscriptionDefinition } from "./types.ts";

export type ActiveSubscription = { definition: SubscriptionDefinition; consumer: Consumer; fromSeq: number };

export class Subscriptions {
  readonly #definitions = new Map<string, { definition: SubscriptionDefinition; source: string }>();
  readonly #consumers = new Map<string, Consumer>();
  #active: ActiveSubscription[] = [];

  /** The consumer of an action (`handler`, `webhook`, …): one per action. */
  addConsumer(consumer: Consumer): this { this.#consumers.set(consumer.action, consumer); return this; }

  /** A subscription: the design's (`source: design`), or a component's. */
  add(definition: SubscriptionDefinition, source = "design"): this {
    if (this.#definitions.has(definition.id)) throw new Error(`Two subscriptions are named ${definition.id}`);
    this.#definitions.set(definition.id, { definition, source });
    return this;
  }

  get active(): ActiveSubscription[] { return this.#active; }

  /**
   * Checks each against its consumer (an action not realized yet is reported, and left inactive;
   * a misconfigured one stops the start), and gives each its row in the outbox.
   */
  async prepare(outbox: EventOutbox, { warn = (_m: string) => {} }: { warn?: (message: string) => void } = {}): Promise<ActiveSubscription[]> {
    const problems: string[] = [];
    const active: ActiveSubscription[] = [];
    const end = await outbox.lastSeq();
    for (const { definition, source } of this.#definitions.values()) {
      const action = Object.keys(definition.do)[0];
      const consumer = this.#consumers.get(action);
      if (!consumer) { warn(`subscription ${definition.id}: "${action}" is not realized by the runtime yet; it is inactive, and its occurrences wait for it`); continue; }
      const why = consumer.check(definition);
      if (why) { problems.push(`subscription ${definition.id}: ${why}`); continue; }
      let state = await outbox.subscription(definition.id);
      if (!state) {
        state = { id: definition.id, source, types: definition.on, fromSeq: definition.from === "start" ? 1 : end + 1, active: definition.active !== false, createdAt: new Date().toISOString() };
        await outbox.putSubscription(state);
      } else if (state.active !== (definition.active !== false) || state.types.join() !== definition.on.join()) {
        state = { ...state, types: definition.on, active: definition.active !== false };
        await outbox.putSubscription(state);
      }
      if (state.active) active.push({ definition, consumer, fromSeq: state.fromSeq });
    }
    // A subscription the design no longer has is kept, inactive, with its delivery state.
    for (const state of await outbox.subscriptionStates()) {
      if (!this.#definitions.has(state.id) && state.active) await outbox.putSubscription({ ...state, active: false });
    }
    if (problems.length) throw new Error(`The subscriptions cannot be delivered:\n  ${problems.join("\n  ")}`);
    this.#active = active;
    return active;
  }
}
