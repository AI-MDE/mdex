// The design's business events and subscriptions (docs/business-events.md §2), checked against the
// model once, when the application starts: an event names its subject, what produces it and the
// facts it carries; a subscription names events that exist and reads only the facts they all carry.
import type { EntityMap } from "../meta/model-types.ts";
import type { EventDefinition, SubscriptionDefinition } from "./types.ts";

const CRUD = new Set(["create", "read", "update", "delete", "get", "list"]);

export class EventCatalog {
  readonly events: Map<string, EventDefinition>;
  readonly subscriptions: Map<string, SubscriptionDefinition>;
  /** `Entity.operation` (or `use-case:<id>`) → the events it produces, detected. */
  readonly #producedBy = new Map<string, EventDefinition[]>();
  /** A use case's id (the design's key) by the name a transaction runs it under (its title), and by its id. */
  readonly #useCaseIds = new Map<string, string>();

  constructor({ events = {}, subscriptions = {}, entities, useCases = new Map() }: {
    events?: Record<string, Omit<EventDefinition, "id">>; subscriptions?: Record<string, Omit<SubscriptionDefinition, "id">>;
    entities: EntityMap; useCases?: Map<string, unknown>;
  }) {
    this.events = new Map(Object.entries(events).map(([id, e]) => [id, { ...e, id } as EventDefinition]));
    this.subscriptions = new Map(Object.entries(subscriptions).map(([id, s]) => [id, { ...s, id } as SubscriptionDefinition]));
    for (const [name, u] of useCases) {
      const id = (u as { id?: string } | undefined)?.id ?? name;
      this.#useCaseIds.set(name, id).set(id, id);
    }
    const problems = [...this.#checkEvents(entities), ...this.#checkSubscriptions()];
    if (problems.length) throw new Error(`The design's business events do not hold:\n  ${problems.join("\n  ")}`);
    for (const e of this.events.values()) {
      if (e.raisedBy === "code" || e.source === "external") continue;
      for (const on of e.on) (this.#producedBy.get(on) ?? this.#producedBy.set(on, []).get(on)!).push(e);
    }
  }

  get empty() { return this.events.size === 0; }

  event(type: string) { return this.events.get(type); }

  /** The events an operation (`Entity.operation`) or a use case (`use-case:<id>`) produces, to detect. */
  producedBy(on: string): EventDefinition[] { return this.#producedBy.get(on) ?? []; }

  /** The id of the use case a transaction runs (`data.operation`, its name), if it is one. */
  useCaseId(operation: string): string | undefined { return this.#useCaseIds.get(operation); }

  /** Whether code running `Entity.operation` may raise this event (declared `raisedBy: code`, on that operation). */
  raisable(type: string, entity: string, operation: string): boolean {
    const e = this.events.get(type);
    return !!e && e.raisedBy === "code" && e.on.includes(`${entity}.${operation}`);
  }

  #checkEvents(entities: EntityMap): string[] {
    const problems: string[] = [];
    for (const e of this.events.values()) {
      const subject = entities.get(e.subject);
      if (!subject) { problems.push(`event ${e.id}: its subject ${e.subject} is not a designed entity`); continue; }
      for (const on of e.on) {
        if (on.startsWith("use-case:")) { if (!this.#useCaseIds.has(on.slice(9))) problems.push(`event ${e.id}: on ${on}, which is not a designed use case`); continue; }
        // A process reports it, from a throw event: through POST /api/business-events, so it is external.
        if (on.startsWith("process:")) { if (e.source !== "external") problems.push(`event ${e.id}: on ${on}: a process reports it, so it is source: external`); continue; }
        const [entity, operation] = on.split(".");
        const def = entities.get(entity);
        if (!def) problems.push(`event ${e.id}: on ${on}, whose entity is not designed`);
        else if (!CRUD.has(operation) && !def.operations?.[operation]) problems.push(`event ${e.id}: on ${on}, which is not one of ${entity}'s operations`);
      }
      if (e.raisedBy !== "code") {
        for (const fact of e.facts ?? []) if (!subject.attributes?.[fact]) problems.push(`event ${e.id}: the fact ${fact} is not an attribute of ${e.subject}`);
      }
      for (const a of e.changed ?? []) if (!subject.attributes?.[a]) problems.push(`event ${e.id}: changed names ${a}, not an attribute of ${e.subject}`);
      for (const a of Object.keys(e.when ?? {})) if (!subject.attributes?.[a]) problems.push(`event ${e.id}: when reads ${a}, not an attribute of ${e.subject}`);
      if (!Number.isInteger(e.version) || e.version < 1) problems.push(`event ${e.id}: version must be a whole number from 1`);
    }
    return problems;
  }

  #checkSubscriptions(): string[] {
    const problems: string[] = [];
    for (const s of this.subscriptions.values()) {
      const events = s.on.map((type) => this.events.get(type));
      s.on.forEach((type, i) => { if (!events[i]) problems.push(`subscription ${s.id}: on ${type}, which is not a declared event`); });
      const actions = Object.keys(s.do ?? {});
      if (actions.length !== 1) problems.push(`subscription ${s.id}: do names ${actions.length ? actions.join(", ") : "nothing"}; it names exactly one action`);
      const known = events.filter(Boolean) as EventDefinition[];
      for (const a of Object.keys(s.when ?? {})) {
        if (known.some((e) => !e.facts.includes(a))) problems.push(`subscription ${s.id}: when reads ${a}, which not every event it is on carries`);
      }
    }
    return problems;
  }
}
