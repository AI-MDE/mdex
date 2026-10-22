// A BPMN service task names an application operation as its implementation, `<Entity>.<operation>`
// (`<bpmn:serviceTask implementation="Claim.verifyCoverage">`), and is carried out by calling it
// through the application's API (ApplicationApi.runOperation): never by code the engine imports.
//
// The record it acts on is the instance's business reference of that entity (its `id` in the body);
// the task's input, when its definition maps one, is the rest of the body. An object answer is
// merged into the instance's data, where gateways and later tasks read it (a snapshot: the record
// itself stays the application's). The call is identified by `<instance>:<task>` (Idempotency-Key).
// A refusal fails the task: the engine call that ran it throws, the instance stays where it was
// saved, and whoever drove it (a completion delivered from the outbox) tries again.
import type { ApplicationApi } from "./ApplicationApi.ts";
import { ProcessRecord } from "./ProcessRecord.ts";

export class ServiceTasks {
  readonly #api: ApplicationApi;

  constructor(api: ApplicationApi) { this.#api = api; }

  /** What the engine walks to find a task's implementation: `provider[entity][operation]`. */
  provider(): Record<string, unknown> {
    const call = (entity: string, operation: string) => (input: unknown, context: any) => this.#run(entity, operation, input, context);
    return new Proxy({}, {
      get: (_target, entity) => (typeof entity !== "string" || entity === "then") ? undefined
        : new Proxy({}, { get: (_t, operation) => (typeof operation !== "string" || operation === "then") ? undefined : call(entity, operation) }),
    });
  }

  async #run(entity: string, operation: string, input: unknown, context: any): Promise<unknown> {
    const execution = context?.item?.token?.execution ?? context;
    const item = context?.item;
    const mark = ProcessRecord.markOf(execution?.instance?.data);
    const ref = Object.values(mark?.businessRefs ?? {}).find((r) => r.entity === entity);
    const args = { ...(input && typeof input === "object" ? input as Record<string, unknown> : {}), ...(ref ? { id: ref.id } : {}) };
    const answer = await this.#api.runOperation(entity, operation, args, { idempotencyKey: `${execution?.id}:${item?.id}` });
    if (answer && typeof answer === "object" && !Array.isArray(answer) && item?.token) item.token.appendData(answer, item);
    return answer;
  }
}
