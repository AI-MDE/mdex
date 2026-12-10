// The messages (mde specs/design/framework/share-component.md; the Method's messaging and sharing Features): sent to
// one or more team members, about a page, a record, or nothing; a share is a message carrying a link. The recipient
// sees what the link opens only as far as their own role allows (`within-role`): a message grants nothing. Kept in
// the store's documents (`messages`), in its transactions; never edited once sent, only marked read by each recipient.
import { randomUUID } from "node:crypto";
import type { Store } from "../store/Store.ts";
import type { Caller } from "../engine/Caller.ts";
import { principalOf } from "../engine/Caller.ts";
import { invalid, notFound } from "../engine/errors.ts";
import { currentCorrelationId } from "../services/logging.js";
import { MessageBox, type MessageBoxValue } from "./MessageBox.ts";
import type { Message, MessageAbout } from "./types.ts";
import type { People } from "./People.ts";
import type { RecordReader } from "./Annotations.ts";

export const MESSAGES = "messages";

/** A message as a person reads it: in their inbox, when they read it. */
export type MessageView = Omit<Message, "to"> & { to: { id: string; name: string; readAt?: string | null }[]; readAt?: string | null };

/** A new message, as the pages send it (POST /api/messages). */
export type NewMessage = { to?: unknown; text?: unknown; about?: unknown; link?: unknown };

const MAX_TEXT = 10_000;
const MAX_RECIPIENTS = 100;

export class Messages {
  readonly #store: Store;
  readonly #people: People;
  readonly #readRecord: RecordReader;

  constructor({ store, people, readRecord }: { store: Store; people: People; readRecord: RecordReader }) {
    this.#store = store;
    this.#people = people;
    this.#readRecord = readRecord;
  }

  /** The person's messages, newest first: those sent to them (`in`, each with when they read it) or those they sent. */
  async box(caller: Caller, box: MessageBoxValue): Promise<MessageView[]> {
    const me = principalOf(caller).id;
    const all = await this.#store.documents(MESSAGES) as Message[];
    const mine = box === MessageBox.Sent ? all.filter((m) => m.from.id === me) : all.filter((m) => m.to.some((r) => r.id === me));
    return mine.sort((a, b) => b.sentAt.localeCompare(a.sentAt)).map((m) => Messages.#view(m, me, box));
  }

  /** Sends a message, or a share (a message with its link). The sender may say only what they may see: a record they can read. */
  async send(input: NewMessage, caller: Caller): Promise<MessageView> {
    const p = principalOf(caller);
    if (!Array.isArray(input.to) || !input.to.length) throw invalid("to: the team members to send it to (their ids)");
    if (input.to.length > MAX_RECIPIENTS) throw invalid(`A message goes to at most ${MAX_RECIPIENTS} people`);
    if (input.to.some((id) => typeof id !== "string")) throw invalid("to: each recipient is a user's id");
    const ids = input.to as string[];
    const people = await this.#people.withIds(ids);
    const unknown = ids.filter((id) => !people.some((x) => x.id === id));
    if (unknown.length) throw invalid(`No team member ${unknown.join(", ")}`);
    const link = Messages.#link(input.link);
    const text = Messages.#text(input.text, !!link);
    const about = await this.#about(input.about, caller);
    const correlationId = currentCorrelationId();
    const message: Message = {
      id: randomUUID(), from: { id: p.id, name: p.name || p.id }, to: people.map((x) => ({ id: x.id, name: x.name, readAt: null })), text,
      ...(about ? { about } : {}), ...(link ? { link } : {}), sentAt: new Date().toISOString(), ...(correlationId ? { correlationId } : {}),
    };
    await this.#store.transaction(async () => { await this.#store.putDocument(MESSAGES, message.id, message); });
    return Messages.#view(message, p.id, MessageBox.Sent);
  }

  /** A message the person received, marked read (once: the first time stays). */
  async markRead(id: string, caller: Caller): Promise<MessageView> {
    const me = principalOf(caller).id;
    return this.#store.transaction(async () => {
      const message = await this.#store.document(MESSAGES, id) as Message | undefined;
      const mine = message?.to.find((r) => r.id === me);
      if (!message || !mine) throw notFound(`No message ${id} for you`);
      if (!mine.readAt) {
        mine.readAt = new Date().toISOString();
        await this.#store.putDocument(MESSAGES, id, message);
      }
      return Messages.#view(message, me, MessageBox.In);
    });
  }

  /** What it is about: a record the sender may read, or a page; none. */
  async #about(value: unknown, caller: Caller): Promise<MessageAbout | undefined> {
    if (value == null) return undefined;
    if (typeof value !== "object" || Array.isArray(value)) throw invalid("about is { entity, id } or { page }");
    const a = value as Record<string, unknown>;
    if (typeof a.entity === "string" && typeof a.id === "string" && a.entity && a.id) {
      await this.#readRecord(a.entity, a.id, caller);
      return { entity: a.entity, id: a.id };
    }
    if (typeof a.page === "string" && a.page) return { page: a.page };
    throw invalid("about is { entity, id } or { page }");
  }

  /** A link inside the application (a path, or a query on the current one); none to another site. */
  static #link(value: unknown): string | undefined {
    if (value == null || value === "") return undefined;
    if (typeof value !== "string" || value.length > 2_000) throw invalid("link is the address of a page of the application");
    if (!/^(\/(?!\/)|\?)/.test(value)) throw invalid("link is a page of this application: a path (/…) or a query (?…), never another site");
    return value;
  }

  static #text(value: unknown, hasLink: boolean): string {
    if (value == null || value === "") { if (hasLink) return ""; throw invalid("Write the message's text"); }
    if (typeof value !== "string") throw invalid("text is text");
    if (value.length > MAX_TEXT) throw invalid(`A message is at most ${MAX_TEXT} characters`);
    if (!value.trim() && !hasLink) throw invalid("Write the message's text");
    return value.trim();
  }

  /** As the person sees it: in their inbox, when they read it, and not when the others did. */
  static #view(m: Message, me: string, box: MessageBoxValue): MessageView {
    if (box === MessageBox.Sent) return { ...m, to: m.to.map((r) => ({ id: r.id, name: r.name, readAt: r.readAt })) };
    return { ...m, to: m.to.map((r) => ({ id: r.id, name: r.name })), readAt: m.to.find((r) => r.id === me)?.readAt ?? null };
  }
}
