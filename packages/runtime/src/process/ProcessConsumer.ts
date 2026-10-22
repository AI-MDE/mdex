// `do: { process: … }`: the process engine, as a consumer of business events (docs/business-events.md
// §6; docs/case-work.md, "the engine advances after commit"). Whatever engine the application provides
// (Component.ProcessEngine, an adapter such as @ai-mde/process-bpmn) is told after the change commits.
// The action's shape is the design schema's (capability-design.schema.json, subscription.do.process):
//
//   { start: "<processKey>" }      starts the process about the occurrence's subject, its business
//                                  reference named after the subject's entity (Claim → `claim`); one
//                                  start per occurrence (its id is the start's idempotency key)
//   { message: "<key>", correlate: "subject" | "<fact>" }
//                                  the message to the instances whose business reference finds them:
//                                  the subject (named after its entity), or the fact's record (named
//                                  after the fact)
//   {}                             the subject is a work item that was completed (Work Item Completed):
//                                  the user task it stands for is done, with the work item's `output`
//
// Delivery is at least once: a repeat is no error (the engine answers a completed task `advanced:
// false`, a repeated start the first start's instance), and a failure is a failed attempt, retried.
import type { Consumer } from "../events/Consumer.ts";
import type { Occurrence, SubscriptionDefinition } from "../events/types.ts";
import type { ProcessEngine, ProcessCaller } from "./ProcessEngine.ts";

/** The business reference name of an entity: its name, first letter lower-cased. */
const referenceName = (entity: string) => entity.charAt(0).toLowerCase() + entity.slice(1);

export class ProcessConsumer implements Consumer {
  readonly action = "process";
  readonly #engine: () => Promise<ProcessEngine>;
  readonly #available: () => boolean;

  /** `engine` gives the application's process engine; `available` says whether it has one. */
  constructor({ engine, available }: { engine: () => Promise<ProcessEngine>; available: () => boolean }) {
    this.#engine = engine;
    this.#available = available;
  }

  check(subscription: SubscriptionDefinition): string | null {
    if (!this.#available()) return `${subscription.id} needs a process engine: the application provides Component.ProcessEngine (an adapter such as @ai-mde/process-bpmn)`;
    const action = subscription.do.process ?? {};
    if (action.start && action.message) return `${subscription.id}: do.process starts a process or sends a message, not both`;
    if (action.correlate && !action.message) return `${subscription.id}: do.process.correlate goes with a message`;
    return null;
  }

  async handle(occurrence: Occurrence, subscription: SubscriptionDefinition): Promise<void> {
    const action = subscription.do.process ?? {};
    const engine = await this.#engine();
    const caller: ProcessCaller = { principalId: occurrence.actor?.id ?? "system", correlationId: occurrence.correlationId ?? occurrence.id, idempotencyKey: occurrence.id };
    const subject = occurrence.subject;
    if (typeof action.start === "string" && action.start) {
      await engine.start({ processKey: action.start, businessRefs: { [referenceName(subject.entity)]: { entity: subject.entity, id: subject.id } }, input: { ...occurrence.data } }, caller);
      return;
    }
    if (typeof action.message === "string" && action.message) {
      const by = typeof action.correlate === "string" && action.correlate ? action.correlate : "subject";
      const value = by === "subject" ? subject.id : occurrence.data?.[by];
      const id = value && typeof value === "object" && "id" in value ? (value as { id: unknown }).id : value;
      if (id == null || id === "") throw new Error(`${subscription.id}: the occurrence has no ${by} to correlate the message ${action.message} by`);
      await engine.message({ messageKey: action.message, correlation: { [by === "subject" ? referenceName(subject.entity) : by]: String(id) }, payload: occurrence.data }, caller);
      return;
    }
    const output = occurrence.data?.output;
    await engine.completeTask({ taskId: subject.id, output: output && typeof output === "object" ? output as Record<string, unknown> : undefined }, caller);
  }
}
