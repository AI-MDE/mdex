// Business events, as one component of the application (docs/business-events.md §10): the catalog,
// the outbox, the recorder, the subscriptions with their consumers, and the dispatcher, made and
// wired once. The application gives it the transaction's data in beforeCommit (`record`), wakes it
// after commit (`afterCommit`), and starts and stops it with itself.
import type { EntityMap } from "../meta/model-types.ts";
import type { TransactionData } from "../entity/types.ts";
import type { Store } from "../store/Store.ts";
import { EventCatalog } from "./EventCatalog.ts";
import type { EventOutbox } from "./EventOutbox.ts";
import { StoreEventOutbox } from "./StoreEventOutbox.ts";
import { EventRecorder, type LabelOf, type ExternalEvent } from "./EventRecorder.ts";
import { Subscriptions } from "./Subscriptions.ts";
import { Dispatcher, type DispatchOptions } from "./Dispatcher.ts";
import { HandlerConsumer } from "./HandlerConsumer.ts";
import { WebhookConsumer } from "./WebhookConsumer.ts";
import type { Consumer } from "./Consumer.ts";
import type { EventDefinition, Occurrence, Raised, SubscriptionDefinition } from "./types.ts";

export type BusinessEventsOptions = {
  events?: Record<string, Omit<EventDefinition, "id">>;
  subscriptions?: Record<string, Omit<SubscriptionDefinition, "id">>;
  entities: EntityMap;
  useCases?: Map<string, unknown>;
  store: Store;
  /** The outbox; the store's documents by default. */
  outbox?: EventOutbox;
  /** The application's name, as each occurrence's `source`. */
  source: string;
  labelOf?: LabelOf;
  /** The object whose methods the `handler` subscriptions name (the Application). */
  handlers?: object;
  /** A setting by name (the webhooks' addresses and secrets). */
  setting?: (name: string) => string | undefined;
  /** More consumers (notifications, the process engine), by action. */
  consumers?: Consumer[];
  dispatch: DispatchOptions;
};

export class BusinessEvents {
  readonly catalog: EventCatalog;
  readonly outbox: EventOutbox;
  readonly recorder: EventRecorder;
  readonly subscriptions: Subscriptions;
  readonly dispatcher: Dispatcher;
  readonly #store: Store;
  #recordedSince = false;

  constructor(options: BusinessEventsOptions) {
    this.#store = options.store;
    this.catalog = new EventCatalog({ events: options.events, subscriptions: options.subscriptions, entities: options.entities, useCases: options.useCases });
    this.outbox = options.outbox ?? new StoreEventOutbox(options.store);
    this.recorder = new EventRecorder({ catalog: this.catalog, outbox: this.outbox, entities: options.entities, source: options.source, labelOf: options.labelOf, now: options.dispatch.now });
    this.subscriptions = new Subscriptions();
    // Backward compatibility for standalone clients. Applications supply the full
    // consumer set from their composition root, so no implementation is forced on them.
    if (options.consumers === undefined) {
      if (options.handlers) this.subscriptions.addConsumer(new HandlerConsumer(options.handlers));
      this.subscriptions.addConsumer(new WebhookConsumer({ setting: options.setting ?? ((n) => process.env[n]) }));
    }
    for (const c of options.consumers ?? []) this.subscriptions.addConsumer(c);
    for (const s of this.catalog.subscriptions.values()) this.subscriptions.add(s);
    this.dispatcher = new Dispatcher(this.outbox, this.subscriptions, options.dispatch);
  }

  /** In the transaction's beforeCommit: what it produced, into the outbox, with it. */
  async record(data: TransactionData, raised: Raised[] = [], context: { correlationId?: string; causationId?: string } = {}): Promise<Occurrence[]> {
    if (this.catalog.empty) return [];
    const recorded = await this.recorder.record(data, raised, context);
    if (recorded.length) this.#recordedSince = true;
    return recorded;
  }

  /**
   * Records an event another system, or the process engine, reports (`source: external`), in a
   * transaction of its own, and delivers it soon.
   */
  async recordExternal(given: ExternalEvent, actor: { id: string; name: string } | null): Promise<Occurrence> {
    const entity = String(given.subject?.entity ?? ""), id = String(given.subject?.id ?? "");
    const occurrence = await this.#store.transaction(async () => this.recorder.recordExternal(given, entity && id ? await this.#store.get(entity, id) : undefined, actor));
    this.dispatcher.wake();
    return occurrence;
  }

  /** The declared events, for a client that reports or reads them: id, title, subject, facts, version, source. */
  types() {
    return [...this.catalog.events.values()].map((e) => ({ id: e.id, title: e.title, subject: e.subject, facts: e.facts, version: e.version, source: e.source ?? "internal" }));
  }

  /** After a commit: deliver soon, when it recorded something. */
  afterCommit(): void {
    if (!this.#recordedSince) return;
    this.#recordedSince = false;
    this.dispatcher.wake();
  }

  /** At start: each subscription's row, then delivery now and on a timer. */
  async start({ intervalSeconds = 30, warn }: { intervalSeconds?: number; warn?: (m: string) => void } = {}): Promise<void> {
    await this.subscriptions.prepare(this.outbox, { warn });
    if (this.subscriptions.active.length) this.dispatcher.start(intervalSeconds);
  }

  stop(): void { this.dispatcher.stop(); }
}
