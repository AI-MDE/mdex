// The application, over its HTTP API, as the engine's machine principal. With logins (AUTH_MODE=local)
// it signs in with its own account (`credentials`) and sends the session as a bearer token, signing
// in again once when the session has ended; without (AUTH_MODE=none) it names its actor and role.
// Each request has a timeout; one that gets no answer, a 5xx or a 429 is tried again, with a growing
// pause, up to `retries` times; any other refusal is final. Nothing here bypasses Authorization: the
// engine's role is granted what the design gives it.
import type { BusinessReference } from "@ai-mde/runtime";
import { ApplicationApiError, Outcome } from "./ApplicationApi.ts";
import type { ApplicationApi, WorkItemDraft, Assignee, OutcomeValue, WorkItemTransitionValue, ApplicationEventType, ReportedEvent } from "./ApplicationApi.ts";

export type MachineCredentials =
  | { email: string; password: string }
  | { actor: string; role: string }
  /** Headers that identify the engine (the runtime's machine token, when the runtime installed the engine). */
  | { headers: Record<string, string> };

export type HttpApplicationApiOptions = {
  /** The application's origin and base (`http://127.0.0.1:3092`), or what gives it when asked (a port known only once it listens). */
  baseUrl: string | (() => string);
  credentials: MachineCredentials;
  /** The entities of the work-items Feature, as the application names them. */
  entities?: { workItem?: string; link?: string; assignment?: string; workItemType?: string };
  timeoutMs?: number;
  retries?: number;
  fetchImpl?: typeof fetch;
};

type Rec = Record<string, unknown>;
const OPEN = "open";

export class HttpApplicationApi implements ApplicationApi {
  readonly #base: () => string;
  readonly #credentials: MachineCredentials;
  readonly #entities: { workItem: string; link: string; assignment: string; workItemType: string };
  readonly #timeoutMs: number;
  readonly #retries: number;
  readonly #fetch: typeof fetch;
  #token: Promise<string> | null = null;

  constructor({ baseUrl, credentials, entities = {}, timeoutMs = 10_000, retries = 2, fetchImpl = fetch }: HttpApplicationApiOptions) {
    this.#base = () => (typeof baseUrl === "function" ? baseUrl() : baseUrl).replace(/\/+$/, "");
    this.#credentials = credentials;
    this.#entities = { workItem: entities.workItem ?? "WorkItem", link: entities.link ?? "Link", assignment: entities.assignment ?? "Assignment", workItemType: entities.workItemType ?? "WorkItemType" };
    this.#timeoutMs = timeoutMs;
    this.#retries = retries;
    this.#fetch = fetchImpl;
  }

  async createWorkItem(draft: WorkItemDraft): Promise<OutcomeValue> {
    if (await this.#workItem(draft.id)) return Outcome.Already;
    try {
      await this.#request("POST", `/api/${this.#entities.workItem}`, { ...draft, origin: "process" }, `create work item ${draft.id}`);
      return Outcome.Done;
    }
    catch (error) {
      // Made meanwhile (another server, a retried call): the same work item.
      if (error instanceof ApplicationApiError && error.status === 409 && await this.#workItem(draft.id)) return Outcome.Already;
      throw error;
    }
  }

  async link(workItemId: string, name: string, ref: BusinessReference): Promise<OutcomeValue> {
    const links = await this.#request("GET", `/api/${this.#entities.link}`, undefined, "read links") as Rec[];
    const linked = links.some((l) => l.workItem === workItemId && (l.target as Rec)?.entity === ref.entity && String((l.target as Rec)?.id) === String(ref.id));
    if (linked) return Outcome.Already;
    await this.#request("POST", `/api/${this.#entities.workItem}/link`, { id: workItemId, name, target: { kind: "record", entity: ref.entity, id: ref.id } }, `link ${workItemId} to ${ref.entity} ${ref.id}`);
    return Outcome.Done;
  }

  async assign(workItemId: string, type: string, assignee: Assignee): Promise<OutcomeValue> {
    const assignments = await this.#request("GET", `/api/${this.#entities.assignment}`, undefined, "read assignments") as Rec[];
    const held = assignments.some((a) => a.workItem === workItemId && a.type === type && a.active !== false
      && (a.assignee as Rec)?.kind === assignee.kind && String((a.assignee as Rec)?.id) === String(assignee.id));
    if (held) return Outcome.Already;
    await this.#request("POST", `/api/${this.#entities.assignment}/assign`, { workItem: workItemId, type, assignee }, `assign ${workItemId}`);
    return Outcome.Done;
  }

  async transitionWorkItem(workItemId: string, transition: WorkItemTransitionValue): Promise<OutcomeValue> {
    const current = await this.#workItem(workItemId);
    if (!current || current.status !== OPEN) return Outcome.Already;
    await this.#request("POST", `/api/${this.#entities.workItem}/${transition}`, { id: workItemId }, `${transition} work item ${workItemId}`);
    return Outcome.Done;
  }

  async runOperation(entity: string, operation: string, args: Record<string, unknown>, { idempotencyKey }: { idempotencyKey: string }): Promise<unknown> {
    return this.#request("POST", `/api/${encodeURIComponent(entity)}/${encodeURIComponent(operation)}`, args, `${entity}.${operation}`, { "Idempotency-Key": idempotencyKey });
  }

  async processTypeOf(processKey: string): Promise<string | undefined> {
    const types = await this.#request("GET", `/api/${this.#entities.workItemType}`, undefined, "read work item types") as Rec[];
    const bound = types.find((t) => t.process === processKey && t.active !== false);
    return bound ? String(bound.code) : undefined;
  }

  async eventTypes(): Promise<ApplicationEventType[]> {
    return await this.#request("GET", "/events/types", undefined, "read the business events") as ApplicationEventType[];
  }

  async recordEvent(event: ReportedEvent, { idempotencyKey }: { idempotencyKey: string }): Promise<OutcomeValue> {
    await this.#request("POST", "/api/business-events", event, `report ${event.type}`, { "Idempotency-Key": idempotencyKey });
    return Outcome.Done;
  }

  async #workItem(id: string): Promise<Rec | null> {
    try { return await this.#request("GET", `/api/${this.#entities.workItem}/${encodeURIComponent(id)}`, undefined, `read work item ${id}`) as Rec; }
    catch (error) { if (error instanceof ApplicationApiError && error.status === 404) return null; throw error; }
  }

  async #request(method: string, path: string, body: unknown, what: string, headers: Record<string, string> = {}, signedInAgain = false): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.#fetch(this.#base() + path, {
          method, signal: AbortSignal.timeout(this.#timeoutMs),
          headers: { "Content-Type": "application/json", ...(await this.#identity()), ...headers },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      }
      catch (error) {
        // No answer: tried again, up to the retries.
        if (attempt < this.#retries) { await this.#pause(attempt); continue; }
        throw new ApplicationApiError(0, { error: String((error as Error)?.message ?? error) }, what);
      }
      const text = await res.text();
      const answer = text ? JSON.parse(text) : null;
      if (res.ok) return answer;
      if (res.status === 401 && "email" in this.#credentials && !signedInAgain) {
        this.#token = null;
        return this.#request(method, path, body, what, headers, true);
      }
      const error = new ApplicationApiError(res.status, answer, what);
      if (error.retryable && attempt < this.#retries) { await this.#pause(attempt); continue; }
      throw error;
    }
  }

  async #identity(): Promise<Record<string, string>> {
    const c = this.#credentials;
    if ("headers" in c) return c.headers;
    if ("actor" in c) return { "x-actor": c.actor, "x-role": c.role };
    this.#token ??= this.#signIn(c).catch((error) => { this.#token = null; throw error; });
    return { Authorization: `Bearer ${await this.#token}` };
  }

  async #signIn({ email, password }: { email: string; password: string }): Promise<string> {
    const res = await this.#fetch(this.#base() + "/auth/login", {
      method: "POST", signal: AbortSignal.timeout(this.#timeoutMs), headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, token: true }),
    });
    const answer = await res.json().catch(() => null);
    if (!res.ok || !answer?.token) throw new ApplicationApiError(res.status, answer, `sign in as ${email}`);
    return answer.token;
  }

  #pause(attempt: number) { return new Promise((r) => setTimeout(r, 200 * 2 ** attempt)); }
}

