// The outbox over the store's own documents (the JSON store's `documents`; on PostgreSQL its own
// relational tables, `mde_events` and the rest, PostgresDocuments.ts), in the store's transactions: an occurrence appended with the change that
// produced it is stored with it, or not at all. The JSON store runs transactions one at a time, so a
// claim there is one sender's. On PostgreSQL a dedicated outbox (its own tables, a claim in one
// statement) takes this one's place for several senders at once (docs/business-events.md §5).
import type { Store, StoredRecord } from "../store/Store.ts";
import type { EventOutbox, OccurrenceQuery, Claimed, ClaimRequest, Finish } from "./EventOutbox.ts";
import type { Occurrence, Delivery, Attempt, SubscriptionState } from "./types.ts";
import { DeliveryStatus } from "./DeliveryStatus.ts";

const EVENTS = "events", META = "event-meta", SUBSCRIPTIONS = "event-subscriptions", DELIVERIES = "event-deliveries", ATTEMPTS = "event-attempts";
const deliveryId = (subscriptionId: string, eventId: string) => `${subscriptionId}|${eventId}`;
const iso = (d: Date) => d.toISOString();

export class StoreEventOutbox implements EventOutbox {
  readonly #store: Store;

  constructor(store: Store) {
    this.#store = store;
  }

  async append(occurrence: Occurrence): Promise<number> {
    if (await this.#store.document(EVENTS, occurrence.id)) throw new Error(`The occurrence ${occurrence.id} is already recorded: the outbox is append-only`);
    const seq = (await this.lastSeq()) + 1;
    await this.#store.putDocument(META, "seq", { value: seq });
    await this.#store.putDocument(EVENTS, occurrence.id, { ...occurrence, seq } as StoredRecord);
    return seq;
  }

  async occurrence(id: string) { return (await this.#store.document(EVENTS, id)) as Occurrence | undefined; }

  async occurrences(query: OccurrenceQuery = {}): Promise<Occurrence[]> {
    const all = (await this.#store.documents(EVENTS)) as Occurrence[];
    return all
      .filter((o) => (!query.type || o.type === query.type)
        && (!query.subjectEntity || o.subject.entity === query.subjectEntity)
        && (!query.subjectId || o.subject.id === query.subjectId)
        && (!query.correlationId || o.correlationId === query.correlationId)
        && (query.afterSeq === undefined || (o.seq ?? 0) > query.afterSeq))
      .sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0))
      .slice(0, query.limit ?? 100);
  }

  async lastSeq(): Promise<number> { return Number((await this.#store.document(META, "seq"))?.value ?? 0); }

  async subscription(id: string) { return (await this.#store.document(SUBSCRIPTIONS, id)) as SubscriptionState | undefined; }
  async subscriptionStates() { return (await this.#store.documents(SUBSCRIPTIONS)) as SubscriptionState[]; }
  async putSubscription(state: SubscriptionState) { await this.#store.putDocument(SUBSCRIPTIONS, state.id, state as unknown as StoredRecord); }

  async claim({ subscriptionId, types, fromSeq, sender, leaseSeconds, limit, settleMs, now }: ClaimRequest): Promise<Claimed[]> {
    return this.#store.transaction(async () => {
      const deliveries = new Map(((await this.#store.documents(DELIVERIES)) as Delivery[]).filter((d) => d.subscriptionId === subscriptionId).map((d) => [d.eventId, d]));
      const unfinished = (o: Occurrence) => [...deliveries.values()].some((d) => d.subjectEntity === o.subject.entity && d.subjectId === o.subject.id
        && d.seq < (o.seq ?? 0) && (d.status === DeliveryStatus.Running || d.status === DeliveryStatus.Failed));
      const settled = now.getTime() - settleMs;
      const due = ((await this.#store.documents(EVENTS)) as Occurrence[])
        .filter((o) => types.includes(o.type) && (o.seq ?? 0) >= fromSeq && Date.parse(o.recordedAt) <= settled)
        .filter((o) => {
          const d = deliveries.get(o.id);
          return !d
            || (d.status === DeliveryStatus.Failed && (!d.nextAttemptAt || Date.parse(d.nextAttemptAt) <= now.getTime()))
            || (d.status === DeliveryStatus.Running && (!d.leaseUntil || Date.parse(d.leaseUntil) < now.getTime()));
        })
        .filter((o) => !unfinished(o))
        .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
      // The earliest per subject only: one batch never holds two of the same subject.
      const seen = new Set<string>(), batch: Occurrence[] = [];
      for (const o of due) {
        const subject = `${o.subject.entity}|${o.subject.id}`;
        if (seen.has(subject)) continue;
        seen.add(subject);
        batch.push(o);
        if (batch.length >= limit) break;
      }
      const leaseUntil = iso(new Date(now.getTime() + leaseSeconds * 1000));
      const claimed: Claimed[] = [];
      for (const o of batch) {
        const before = deliveries.get(o.id);
        const delivery: Delivery = {
          subscriptionId, eventId: o.id, seq: o.seq ?? 0, subjectEntity: o.subject.entity, subjectId: o.subject.id,
          status: DeliveryStatus.Running, attempts: (before?.attempts ?? 0) + 1, claimedBy: sender, leaseUntil,
          nextAttemptAt: null, lastError: before?.lastError ?? null, deliveredAt: null,
        };
        await this.#store.putDocument(DELIVERIES, deliveryId(subscriptionId, o.id), delivery as unknown as StoredRecord);
        claimed.push({ delivery, occurrence: o });
      }
      return claimed;
    });
  }

  async finish({ subscriptionId, eventId, sender, status, startedAt, error, nextAttemptAt = null, now }: Finish): Promise<boolean> {
    return this.#store.transaction(async () => {
      const id = deliveryId(subscriptionId, eventId);
      const d = (await this.#store.document(DELIVERIES, id)) as Delivery | undefined;
      const holds = !!d && d.status === DeliveryStatus.Running && d.claimedBy === sender;
      const attempt: Attempt = { subscriptionId, eventId, attempt: d?.attempts ?? 0, claimedBy: sender, startedAt, endedAt: iso(now), outcome: holds ? status : DeliveryStatus.Failed, ...(holds ? (error ? { error } : {}) : { error: `lease lost: ${error ?? status}` }) };
      await this.#store.putDocument(ATTEMPTS, `${id}|${attempt.attempt}|${sender}`, attempt as unknown as StoredRecord);
      if (!holds) return false;
      await this.#store.putDocument(DELIVERIES, id, {
        ...d, status, claimedBy: null, leaseUntil: null, nextAttemptAt, lastError: error ?? d!.lastError ?? null,
        deliveredAt: status === DeliveryStatus.Delivered ? iso(now) : null,
      } as unknown as StoredRecord);
      return true;
    });
  }

  async deliveries(subscriptionId?: string) {
    return ((await this.#store.documents(DELIVERIES)) as Delivery[]).filter((d) => !subscriptionId || d.subscriptionId === subscriptionId).sort((a, b) => a.seq - b.seq);
  }

  async attempts(subscriptionId: string, eventId: string) {
    return ((await this.#store.documents(ATTEMPTS)) as Attempt[]).filter((a) => a.subscriptionId === subscriptionId && a.eventId === eventId).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  }

  async retry(subscriptionId: string, eventId: string, now: Date) {
    return this.#store.transaction(async () => {
      const id = deliveryId(subscriptionId, eventId);
      const d = (await this.#store.document(DELIVERIES, id)) as Delivery | undefined;
      if (!d || d.status !== DeliveryStatus.Dead) return false;
      await this.#store.putDocument(DELIVERIES, id, { ...d, status: DeliveryStatus.Failed, nextAttemptAt: iso(now) } as unknown as StoredRecord);
      return true;
    });
  }

  async discard(subscriptionId: string, eventId: string, now: Date) {
    return this.#store.transaction(async () => {
      const id = deliveryId(subscriptionId, eventId);
      const d = (await this.#store.document(DELIVERIES, id)) as Delivery | undefined;
      if (!d || (d.status !== DeliveryStatus.Dead && d.status !== DeliveryStatus.Failed)) return false;
      await this.#store.putDocument(DELIVERIES, id, { ...d, status: DeliveryStatus.Discarded, nextAttemptAt: null, discardedAt: iso(now) } as unknown as StoredRecord);
      return true;
    });
  }
}
