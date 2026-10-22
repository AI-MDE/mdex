// The one recorder (the Method's recordBusinessEvent; docs/business-events.md §3): from a
// transaction's data, in its beforeCommit, it records each declared event that happened, and the
// ones the code raised by name, into the outbox, in that same transaction. It knows nothing of who
// will consume them. An undeclared event, or one raised from an operation its declaration does not
// name, is a fault: the transaction rolls back.
import { randomUUID } from "node:crypto";
import type { EntityMap } from "../meta/model-types.ts";
import type { Rec, TransactionData, TransactionOperationData } from "../entity/types.ts";
import { whenHolds } from "../meta/conditions.ts";
import { invalid } from "../contracts/errors.ts";
import type { EventCatalog } from "./EventCatalog.ts";
import type { EventOutbox } from "./EventOutbox.ts";
import type { EventDefinition, Occurrence, Raised } from "./types.ts";

/** A record's label, for the subject and for a reference carried as a fact (`{ id, label }`); the subject's record is given (a deleted one is no longer stored). */
export type LabelOf = (entity: string, id: string, record?: Rec) => Promise<string>;

/** What a reporter sends: the event's type (its id), version, subject, facts, and the keys that trace it. */
export type ExternalEvent = { type: string; version?: number; subject: { entity: string; id: string }; data?: Rec; correlationId?: string; causationId?: string };

export class EventRecorder {
  readonly #catalog: EventCatalog;
  readonly #outbox: EventOutbox;
  readonly #entities: EntityMap;
  readonly #source: string;
  readonly #labelOf: LabelOf;
  readonly #now: () => Date;

  /** `now`: the clock, the dispatcher's too, so what it settles and claims is on one time. */
  constructor({ catalog, outbox, entities, source, labelOf = async (_e, id) => id, now = () => new Date() }: { catalog: EventCatalog; outbox: EventOutbox; entities: EntityMap; source: string; labelOf?: LabelOf; now?: () => Date }) {
    this.#catalog = catalog;
    this.#outbox = outbox;
    this.#entities = entities;
    this.#source = source;
    this.#labelOf = labelOf;
    this.#now = now;
  }

  /**
   * Records what the transaction produced: the events detected on its operations (and on its use
   * case), then those raised by name. One occurrence per event and subject in a transaction.
   */
  async record(data: TransactionData, raised: Raised[] = [], { correlationId, causationId }: { correlationId?: string; causationId?: string } = {}): Promise<Occurrence[]> {
    const recorded: Occurrence[] = [];
    const once = new Set<string>();
    const add = async (e: EventDefinition, record: Rec, cause: string, at: string, facts?: Rec) => {
      const subjectId = String(record[this.#entities.get(e.subject)?.key || "id"] ?? "");
      const key = `${e.id}|${subjectId}`;
      if (once.has(key)) return;
      once.add(key);
      const occurrence = await this.#occurrence(e, record, facts, { data, at, cause: causationId ?? cause, correlationId });
      occurrence.seq = await this.#outbox.append(occurrence);
      recorded.push(occurrence);
    };

    for (const op of data.operations) {
      for (const e of this.#catalog.producedBy(`${op.entity}.${op.operation}`)) {
        if (e.subject === op.entity && this.#happened(e, op)) await add(e, op.record, `op:${op.entity}.${op.operation}`, op.at);
      }
    }
    // A use case's events: on the records of its subject the use case wrote, when it commits.
    const useCase = this.#catalog.useCaseId(data.operation);
    for (const e of useCase ? this.#catalog.producedBy(`use-case:${useCase}`) : []) {
      for (const op of data.operations.filter((o) => o.entity === e.subject)) {
        if (this.#happened(e, op)) await add(e, op.record, `use-case:${useCase}`, op.at);
      }
    }
    for (const r of raised) {
      const e = this.#catalog.event(r.type);
      if (!e) throw new Error(`${r.entity}.${r.operation} raised "${r.type}", which the design does not declare`);
      if (!this.#catalog.raisable(r.type, r.entity, r.operation)) throw new Error(`${r.entity}.${r.operation} raised "${r.type}", which its declaration does not let that operation raise (raisedBy: code, on ${e.on.join(", ")})`);
      const undeclared = Object.keys(r.facts ?? {}).filter((f) => !e.facts.includes(f));
      if (undeclared.length) throw new Error(`${r.type} was raised with facts it does not declare: ${undeclared.join(", ")}`);
      await add(e, r.record, `code:${r.entity}.${r.operation}`, this.#now().toISOString(), r.facts);
    }
    return recorded;
  }

  /**
   * An event another system (or the process engine) reports (docs/business-events.md §7): only one the
   * design declares `source: external`, about a record of its subject that exists, with only its
   * declared facts (one not given is the record's). Appended to the outbox; the caller commits it.
   */
  async recordExternal(given: ExternalEvent, record: Rec | undefined, actor: { id: string; name: string } | null): Promise<Occurrence> {
    const e = this.#catalog.event(String(given.type ?? ""));
    if (!e) throw invalid(`${given.type} is not an event the design declares`);
    if (e.source !== "external") throw invalid(`${e.id} is produced by the application itself, not reported (its declaration is not source: external)`);
    if (given.version !== undefined && Number(given.version) !== e.version) throw invalid(`${e.id} is at version ${e.version}, not ${given.version}`);
    if (!given.subject || given.subject.entity !== e.subject || !given.subject.id) throw invalid(`${e.id} is about a ${e.subject}: subject { entity: "${e.subject}", id }`);
    if (!record) throw invalid(`${e.subject} ${given.subject.id} does not exist`);
    const facts = given.data ?? {};
    const undeclared = Object.keys(facts).filter((f) => !e.facts.includes(f));
    if (undeclared.length) throw invalid(`${e.id} declares no ${undeclared.join(", ")}: its facts are ${e.facts.join(", ") || "none"}`);
    const at = this.#now().toISOString();
    const occurrence = await this.#occurrence(e, record, facts, {
      data: { id: "external", principal: actor ?? undefined, operations: [] } as unknown as TransactionData, at,
      cause: given.causationId ?? "external", correlationId: given.correlationId,
    });
    occurrence.seq = await this.#outbox.append(occurrence);
    return occurrence;
  }

  /** Whether the event happened on this operation: its `when` holds on the record as written; on an update, a `changed` attribute changed. */
  #happened(e: EventDefinition, op: TransactionOperationData): boolean {
    if (e.changed?.length && op.action === "update" && !e.changed.some((a) => op.changed.includes(a))) return false;
    return !e.when || whenHolds(e.when as never, op.record, `event ${e.id}`);
  }

  async #occurrence(e: EventDefinition, record: Rec, given: Rec | undefined, { data, at, cause, correlationId }: { data: TransactionData; at: string; cause: string; correlationId?: string }): Promise<Occurrence> {
    const subject = this.#entities.get(e.subject)!;
    const subjectId = String(record[subject.key || "id"] ?? "");
    const facts: Rec = {};
    for (const fact of e.facts) {
      const value = given && fact in given ? given[fact] : record[fact];
      const spec = subject.attributes?.[fact];
      facts[fact] = spec?.type === "reference" && value != null && value !== ""
        ? { id: String(value), label: await this.#labelOf(spec.entity as string, String(value)) }
        : value ?? null;
    }
    return {
      id: `evt_${randomUUID()}`,
      type: e.id,
      version: e.version,
      source: this.#source,
      subject: { entity: e.subject, id: subjectId, label: await this.#labelOf(e.subject, subjectId, record) },
      occurredAt: at,
      recordedAt: this.#now().toISOString(),
      actor: data.principal ? { id: data.principal.id, name: data.principal.name } : null,
      ...(correlationId ? { correlationId } : {}),
      causationId: cause,
      transactionId: data.id,
      data: facts,
    };
  }
}
