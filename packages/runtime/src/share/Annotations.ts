// The notes (mde specs/design/framework/share-component.md; the Method's annotations Feature): threads on a page, an
// element of it, or a record, each with its comments. A thread is its author's own unless shared; shared, everyone who
// may see its page (anyone signed in) or its record (whoever may read it) sees it, replies under it, and resolves or
// reopens it. Only a comment's author edits or deletes it; deleting a thread's first comment deletes the thread.
// Kept in the store's documents (`annotations`), in its transactions; each carries the request's correlation ID.
import { randomUUID } from "node:crypto";
import type { Store } from "../store/Store.ts";
import type { Caller } from "../engine/Caller.ts";
import { principalOf } from "../engine/Caller.ts";
import { invalid, forbidden, notFound } from "../engine/errors.ts";
import { currentCorrelationId } from "../services/logging.js";
import { ThreadStatus } from "./ThreadStatus.ts";
import type { Thread, ThreadComment, ElementAnchor, Person } from "./types.ts";
import type { Screenshots } from "./Screenshots.ts";
import type { AgentNotes } from "./AgentNotes.ts";

export const ANNOTATIONS = "annotations";

/** The project's AI, as the author of the answers it gives. */
export const AGENT: Person = { id: "AI", name: "AI" };

/** A new thread, as the pages send it (POST /api/annotations). */
export type NewThread = { page?: unknown; entity?: unknown; id?: unknown; element?: unknown; text?: unknown; shared?: unknown; screenshot?: unknown };

/** Whether a person may read a record: the engine's own read, refused (403 or 404) when they may not. */
export type RecordReader = (entity: string, id: string, caller: Caller) => Promise<unknown>;

const MAX_TEXT = 10_000;
const MAX_ANCHOR = 2_000;

export class Annotations {
  readonly #store: Store;
  readonly #readRecord: RecordReader;
  readonly #screenshots: Screenshots;
  readonly #agent: AgentNotes;
  /** Whether a thread may be shared (the Feature's `sharing` parameter). */
  readonly #sharing: boolean;

  constructor({ store, readRecord, screenshots, agent, sharing }: { store: Store; readRecord: RecordReader; screenshots: Screenshots; agent: AgentNotes; sharing: boolean }) {
    this.#store = store;
    this.#readRecord = readRecord;
    this.#screenshots = screenshots;
    this.#agent = agent;
    this.#sharing = sharing;
  }

  // ---- reads ----

  /** The threads on a page the person sees: their own, and the shared ones; the resolved ones only when asked. */
  async onPage(page: string, caller: Caller, { resolved = false } = {}): Promise<Thread[]> {
    return this.#listed((t) => t.page === page, caller, resolved);
  }

  /** The threads on a record the person sees, wherever they were left; refused when the person may not read the record. */
  async onRecord(entity: string, id: string, caller: Caller, { resolved = false } = {}): Promise<Thread[]> {
    await this.#readRecord(entity, id, caller);
    return this.#listed((t) => t.entity === entity && t.recordId === id, caller, resolved);
  }

  /** One thread the person sees (404 when there is none, or it is not theirs to see). */
  async one(id: string, caller: Caller): Promise<Thread> {
    const thread = await this.#store.document(ANNOTATIONS, id) as Thread | undefined;
    if (!thread || !(await this.#sees(thread, caller))) throw notFound(`No note ${id}`);
    return thread;
  }

  // ---- changes ----

  /** A new thread and its first comment; with a screenshot, stored beside the data. */
  async create(input: NewThread, caller: Caller): Promise<Thread> {
    const me = Annotations.#person(caller);
    const text = Annotations.#text(input.text);
    const page = Annotations.#optional(input.page, "page");
    const entity = Annotations.#optional(input.entity, "entity"), recordId = Annotations.#optional(input.id, "id");
    if (!page && !entity) throw invalid("A note is on a page or a record: give page, or entity and id");
    if (!!entity !== !!recordId) throw invalid("A note on a record gives both entity and id");
    if (entity) await this.#readRecord(entity, recordId!, caller);
    const shared = input.shared === true;
    if (shared && !this.#sharing) throw forbidden("This application keeps every note private to its author");
    const now = new Date().toISOString(), id = randomUUID(), correlationId = currentCorrelationId();
    const thread: Thread = {
      id, ...(page ? { page } : {}), ...(entity ? { entity, recordId } : {}), element: Annotations.#anchor(input.element),
      shared, status: ThreadStatus.Open, author: me, screenshot: null, createdAt: now, updatedAt: now, ...(correlationId ? { correlationId } : {}),
      comments: [{ n: 1, author: me, text, createdAt: now, ...(correlationId ? { correlationId } : {}) }],
    };
    if (input.screenshot != null) {
      if (typeof input.screenshot !== "string") throw invalid("The screenshot is an image (a data: URL)");
      thread.screenshot = this.#screenshots.save(id, input.screenshot);
    }
    await this.#store.transaction(async () => { await this.#store.putDocument(ANNOTATIONS, id, thread); });
    return thread;
  }

  /** A reply, by anyone who sees the thread. */
  async reply(id: string, text: unknown, caller: Caller): Promise<Thread> {
    return this.#change(id, caller, (thread) => {
      const now = new Date().toISOString(), correlationId = currentCorrelationId();
      thread.comments.push({ n: Annotations.#next(thread), author: Annotations.#person(caller), text: Annotations.#text(text), createdAt: now, ...(correlationId ? { correlationId } : {}) });
    });
  }

  /** Shared or private (its author only), open or resolved (anyone who sees it). */
  async update(id: string, change: { shared?: unknown; status?: unknown }, caller: Caller): Promise<Thread> {
    return this.#change(id, caller, (thread) => {
      if (change.shared !== undefined) {
        if (typeof change.shared !== "boolean") throw invalid("shared is true or false");
        if (thread.author.id !== principalOf(caller).id) throw forbidden("Only its author makes a note shared or private");
        if (change.shared && !this.#sharing) throw forbidden("This application keeps every note private to its author");
        thread.shared = change.shared;
      }
      if (change.status !== undefined) {
        if (!Object.values(ThreadStatus).includes(change.status as never)) throw invalid(`status is ${Object.values(ThreadStatus).join(" or ")}`);
        thread.status = change.status as string;
      }
    });
  }

  /** A comment's text changed, by its author. */
  async editComment(id: string, n: number, text: unknown, caller: Caller): Promise<Thread> {
    return this.#change(id, caller, (thread) => {
      const comment = Annotations.#ownComment(thread, n, caller);
      comment.text = Annotations.#text(text);
      comment.updatedAt = new Date().toISOString();
    });
  }

  /** A comment deleted by its author; the first one deleted, the thread goes with its replies. Null when the thread went. */
  async deleteComment(id: string, n: number, caller: Caller): Promise<Thread | null> {
    const thread = await this.one(id, caller);
    Annotations.#ownComment(thread, n, caller);
    if (thread.comments[0].n === n) {
      await this.#store.transaction(async () => { await this.#store.removeDocument(ANNOTATIONS, id); });
      this.#screenshots.remove(thread.screenshot);
      return null;
    }
    return this.#change(id, caller, (t) => { t.comments = t.comments.filter((c) => c.n !== n); });
  }

  /** The thread handed to the project's AI (the Workbench's notes); its answer comes back as a reply. */
  async sendToAgent(id: string, caller: Caller): Promise<Thread> {
    const thread = await this.one(id, caller);
    if (thread.agent && !thread.agent.answeredAt) throw invalid("This note is with the AI already: its answer will come as a reply");
    const noteId = this.#agent.send(thread, thread.screenshot ? this.#screenshots.pathOf(thread.screenshot) : null);
    return this.#change(id, caller, (t) => { t.agent = { noteId, sentAt: new Date().toISOString() }; });
  }

  /** A thread's screenshot, for whoever sees the thread; null when it has none. */
  async screenshot(id: string, caller: Caller) {
    const thread = await this.one(id, caller);
    return thread.screenshot ? this.#screenshots.read(thread.screenshot) : null;
  }

  // ---- the rules ----

  /** Whether the person sees the thread: their own; shared, on a page (anyone signed in) or on a record they may read. */
  async #sees(thread: Thread, caller: Caller): Promise<boolean> {
    if (thread.author.id === principalOf(caller).id) return true;
    if (!thread.shared) return false;
    if (!thread.entity) return true;
    try { await this.#readRecord(thread.entity, thread.recordId!, caller); return true; } catch { return false; }
  }

  async #listed(where: (t: Thread) => boolean, caller: Caller, resolved: boolean): Promise<Thread[]> {
    const all = (await this.#store.documents(ANNOTATIONS) as Thread[]).filter(where).filter((t) => resolved || t.status === ThreadStatus.Open);
    const seen: Thread[] = [];
    for (const t of all) if (await this.#sees(t, caller)) seen.push(await this.#withAnswer(t));
    return seen.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** A thread with the AI's answer as a reply, once the agent has written it (read when the thread is). */
  async #withAnswer(thread: Thread): Promise<Thread> {
    if (!thread.agent || thread.agent.answeredAt) return thread;
    const answer = this.#agent.answerOf(thread.agent.noteId);
    if (!answer) return thread;
    const now = new Date().toISOString();
    thread.comments.push({ n: Annotations.#next(thread), author: AGENT, text: answer, createdAt: now });
    thread.agent = { ...thread.agent, answeredAt: now };
    thread.updatedAt = now;
    await this.#store.transaction(async () => { await this.#store.putDocument(ANNOTATIONS, thread.id, thread); });
    return thread;
  }

  async #change(id: string, caller: Caller, change: (thread: Thread) => void): Promise<Thread> {
    return this.#store.transaction(async () => {
      const thread = await this.one(id, caller);
      change(thread);
      thread.updatedAt = new Date().toISOString();
      await this.#store.putDocument(ANNOTATIONS, id, thread);
      return thread;
    });
  }

  static #ownComment(thread: Thread, n: number, caller: Caller): ThreadComment {
    const comment = thread.comments.find((c) => c.n === n);
    if (!comment) throw notFound(`No comment ${n} in note ${thread.id}`);
    if (comment.author.id !== principalOf(caller).id) throw forbidden("Only its author edits or deletes a comment");
    return comment;
  }

  static #next(thread: Thread) { return Math.max(0, ...thread.comments.map((c) => c.n)) + 1; }

  static #person(caller: Caller): Person {
    const p = principalOf(caller);
    return { id: p.id, name: p.name || p.id };
  }

  static #text(value: unknown): string {
    if (typeof value !== "string" || !value.trim()) throw invalid("Write the note's text");
    if (value.length > MAX_TEXT) throw invalid(`A comment is at most ${MAX_TEXT} characters`);
    return value.trim();
  }

  static #optional(value: unknown, name: string): string | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value !== "string") throw invalid(`${name} is text`);
    return value;
  }

  /** The element, as the pages describe it (src/anchor.js): its id, test id, DOM path, text and tag, each text. */
  static #anchor(value: unknown): ElementAnchor | null {
    if (value == null) return null;
    if (typeof value !== "object" || Array.isArray(value)) throw invalid("element is the element's anchor: { id?, testid?, path?, text?, tag? }");
    const given = value as Record<string, unknown>, anchor: ElementAnchor = {};
    for (const key of ["id", "testid", "path", "text", "tag"] as const) {
      const v = given[key];
      if (v == null || v === "") continue;
      if (typeof v !== "string") throw invalid(`element.${key} is text`);
      anchor[key] = v.slice(0, MAX_ANCHOR);
    }
    if (!anchor.id && !anchor.testid && !anchor.path) throw invalid("element names the element: its id, its data-testid, or its DOM path");
    return anchor;
  }
}
