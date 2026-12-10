// The business events' routes (docs/business-events.md §7): what the outbox holds, and the
// administrator's view of delivery. An occurrence carries facts about records, so the outbox is read
// by the administrator (and the Workbench); a record's own occurrences by whoever may read the record.
//
//   GET  /events?type=&entity=&subject=&correlation=&after=&limit=   occurrences, newest first
//   GET  /events/<id>                                                 one, with its deliveries and attempts
//   GET  /events/subscriptions                                        each subscription, with its backlog
//   POST /events/subscriptions/<id>/deliveries/<event>/retry          a dead delivery made due again
//   POST /events/subscriptions/<id>/deliveries/<event>/discard        a failed or dead delivery set aside for good
//   GET  /history/<Entity>/<id>/events                                one record's occurrences
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Engine } from "../engine/Engine.ts";
import type { Caller } from "../engine/Caller.ts";
import { principalOf } from "../engine/Caller.ts";
import { forbidden, notFound } from "../engine/errors.ts";
import type { BusinessEvents } from "../events/BusinessEvents.ts";
import { DeliveryStatus, type DeliveryStatusValue } from "../events/DeliveryStatus.ts";

type Send = (res: ServerResponse, status: number, value?: unknown) => void;

export class EventRoutes {
  readonly #events: BusinessEvents;
  readonly #engine: Engine;
  readonly #send: Send;
  /** The entity a path segment names (refused when none). */
  readonly #entityOf: (segment: string) => string;

  constructor({ events, engine, send, entityOf }: { events: BusinessEvents; engine: Engine; send: Send; entityOf: (segment: string) => string }) {
    this.#events = events;
    this.#engine = engine;
    this.#send = send;
    this.#entityOf = entityOf;
  }

  /** Answers the request when it is one of these routes; false otherwise. */
  async handle(req: IncomingMessage, res: ServerResponse, url: URL, segments: string[], caller: () => Promise<Caller>): Promise<boolean> {
    const get = req.method === "GET";
    if (segments[0] === "history" && segments.length === 4 && segments[3] === "events" && get) {
      const entity = this.#entityOf(segments[1]), id = decodeURIComponent(segments[2]);
      await this.#engine.get(entity, id, await caller());   // may the caller read the record
      this.#send(res, 200, await this.#events.outbox.occurrences({ subjectEntity: entity, subjectId: id, limit: 500 }));
      return true;
    }
    if (segments[0] !== "events") return false;
    this.#administer(await caller());
    const outbox = this.#events.outbox;
    if (get && segments.length === 1) {
      const q = url.searchParams;
      const after = q.get("after"), limit = q.get("limit");
      this.#send(res, 200, await outbox.occurrences({
        type: q.get("type") ?? undefined, subjectEntity: q.get("entity") ?? undefined, subjectId: q.get("subject") ?? undefined,
        correlationId: q.get("correlation") ?? undefined, afterSeq: after ? Number(after) : undefined, limit: limit ? Math.min(Number(limit), 1000) : undefined,
      }));
      return true;
    }
    if (get && segments.length === 2 && segments[1] === "subscriptions") {
      this.#send(res, 200, await this.#subscriptions());
      return true;
    }
    if (get && segments.length === 2) {
      const id = decodeURIComponent(segments[1]);
      const occurrence = await outbox.occurrence(id);
      if (!occurrence) throw notFound(`event ${id} not found`);
      const deliveries = (await outbox.deliveries()).filter((d) => d.eventId === id);
      const withAttempts = [];
      for (const d of deliveries) withAttempts.push({ ...d, attempts: await outbox.attempts(d.subscriptionId, id) });
      this.#send(res, 200, { ...occurrence, deliveries: withAttempts });
      return true;
    }
    if (req.method === "POST" && segments.length === 6 && segments[1] === "subscriptions" && segments[3] === "deliveries" && segments[5] === "retry") {
      const [subscriptionId, eventId] = [decodeURIComponent(segments[2]), decodeURIComponent(segments[4])];
      if (!await outbox.retry(subscriptionId, eventId, new Date())) throw notFound(`no dead delivery of ${eventId} to ${subscriptionId}`);
      this.#events.dispatcher.wake();
      this.#send(res, 200, { retried: true });
      return true;
    }
    if (req.method === "POST" && segments.length === 6 && segments[1] === "subscriptions" && segments[3] === "deliveries" && segments[5] === "discard") {
      const [subscriptionId, eventId] = [decodeURIComponent(segments[2]), decodeURIComponent(segments[4])];
      if (!await outbox.discard(subscriptionId, eventId, new Date())) throw notFound(`no failed or dead delivery of ${eventId} to ${subscriptionId}`);
      this.#send(res, 200, { discarded: true });
      return true;
    }
    this.#send(res, 404, { error: "Not found" });
    return true;
  }

  /** The outbox and its delivery are the administrator's (the user administrator, the system, the Workbench). */
  #administer(caller: Caller) {
    if (caller.bypass || this.#engine.linksUsers(principalOf(caller))) return;
    throw forbidden("Only the administrator reads the business events");
  }

  /** Each subscription as stored, with what it has delivered, what failed, and what is dead. */
  async #subscriptions() {
    const outbox = this.#events.outbox;
    const deliveries = await outbox.deliveries();
    const states = await outbox.subscriptionStates();
    return states.map((s) => {
      const own = deliveries.filter((d) => d.subscriptionId === s.id);
      const count = (status: DeliveryStatusValue) => own.filter((d) => d.status === status).length;
      return { ...s, definition: this.#events.catalog.subscriptions.get(s.id) ?? null, delivered: count(DeliveryStatus.Delivered), skipped: count(DeliveryStatus.Skipped), running: count(DeliveryStatus.Running), failed: count(DeliveryStatus.Failed), dead: count(DeliveryStatus.Dead) };
    });
  }
}
