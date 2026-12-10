// The Share component's routes (mde specs/design/framework/share-component.md): notes, messages and shares, on the
// application's own API, as the signed-in person (401 without one). A Feature turned off answers 404, as does every
// route with no logins (AUTH_MODE=none: the pages keep a person's notes in the browser). An application entity whose
// path is one of these (an entity Message is /api/messages) keeps it: that Feature's routes are off, and the log says so.
//
//   GET    /api/share                                    what the Share button offers here (the settings)
//   GET    /api/annotations?page=<route>[&resolved=1]     the threads on a page the person sees
//   GET    /api/annotations?entity=<Entity>&id=<id>[&resolved=1]   the threads on a record
//   POST   /api/annotations                              a thread and its first comment
//   POST   /api/annotations/<id>/comments                a reply
//   PATCH  /api/annotations/<id>                         { shared?, status? }
//   PATCH  /api/annotations/<id>/comments/<n>            { text }: its author edits it
//   DELETE /api/annotations/<id>/comments/<n>            its author deletes it (the first: the thread)
//   POST   /api/annotations/<id>/agent                   the thread sent to the project's AI
//   GET    /api/annotations/<id>/screenshot              its screenshot
//   GET    /api/people?q=                                team members to send to
//   GET    /api/messages?box=in|sent                     the person's messages
//   POST   /api/messages                                 send one (a share: with its link)
//   PATCH  /api/messages/<id>                            { read: true }
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Caller } from "../engine/Caller.ts";
import { RuntimeError } from "../engine/errors.ts";
import type { ShareSettings } from "../share/ShareSettings.ts";
import { ShareFeature, type ShareFeatureId } from "../share/ShareFeature.ts";
import { MessageBox } from "../share/MessageBox.ts";
import type { Annotations } from "../share/Annotations.ts";
import type { Messages } from "../share/Messages.ts";
import type { People } from "../share/People.ts";

type Send = (res: ServerResponse, status: number, value?: unknown) => void;
type ReadBody = (req: IncomingMessage, limit?: number) => Promise<Record<string, unknown>>;

/** The path segment of each of the component's resources, under /api. */
const Resource = { Settings: "share", Annotations: "annotations", People: "people", Messages: "messages" } as const;

/** A new note may carry its screenshot: a bigger body than the API's usual. */
const NOTE_BODY_BYTES = 12 * 1024 * 1024;

export class ShareRoutes {
  readonly #settings: ShareSettings;
  readonly #annotations: Annotations;
  readonly #messages: Messages;
  readonly #people: People;
  readonly #send: Send;
  readonly #readBody: ReadBody;
  /** The resources an application entity has taken (its path is the same): left to it. */
  readonly #taken: ReadonlySet<string>;

  constructor({ settings, annotations, messages, people, send, readBody, entityAt, warn }: {
    settings: ShareSettings; annotations: Annotations; messages: Messages; people: People; send: Send; readBody: ReadBody;
    /** The entity a path segment names, if any (`messages` is the entity Message's). */
    entityAt: (segment: string) => string | undefined;
    warn: (message: string) => void;
  }) {
    this.#settings = settings;
    this.#annotations = annotations;
    this.#messages = messages;
    this.#people = people;
    this.#send = send;
    this.#readBody = readBody;
    const taken = Object.values(Resource).filter((segment) => entityAt(segment));
    this.#taken = new Set(taken);
    for (const segment of taken) warn(`/api/${segment} is the entity ${entityAt(segment)}'s: the Share component's ${segment} are off in this application`);
  }

  /** Answers the request when it is one of these routes; false otherwise (left to the records' routes). */
  async handle(req: IncomingMessage, res: ServerResponse, url: URL, segments: string[], caller: () => Promise<Caller>): Promise<boolean> {
    if (segments[0] !== "api" || !segments[1] || this.#taken.has(segments[1])) return false;
    switch (segments[1]) {
      case Resource.Settings:
        if (req.method !== "GET" || segments.length !== 2) return false;
        this.#send(res, 200, this.#settings.toJSON());
        return true;
      case Resource.Annotations:
        this.#need([ShareFeature.Annotations]);
        await this.#annotationRoutes(req, res, url, segments.slice(2).map(ShareRoutes.#decode), await caller());
        return true;
      case Resource.People:
        this.#need([ShareFeature.Messaging, ShareFeature.Sharing]);
        if (req.method !== "GET" || segments.length !== 2) { this.#notAllowed(res); return true; }
        await caller();
        this.#send(res, 200, await this.#people.search(url.searchParams.get("q") ?? ""));
        return true;
      case Resource.Messages:
        this.#need([ShareFeature.Messaging, ShareFeature.Sharing]);
        await this.#messageRoutes(req, res, url, segments.slice(2).map(ShareRoutes.#decode), await caller());
        return true;
      default:
        return false;
    }
  }

  async #annotationRoutes(req: IncomingMessage, res: ServerResponse, url: URL, rest: string[], caller: Caller) {
    const [id, part, n, extra] = rest;
    const q = url.searchParams, resolved = ["1", "true"].includes(q.get("resolved") ?? "");
    if (extra !== undefined) return this.#notFound(res);
    if (id === undefined) {
      if (req.method === "GET") {
        const entity = q.get("entity"), recordId = q.get("id"), page = q.get("page");
        if (entity && recordId) return this.#send(res, 200, await this.#annotations.onRecord(entity, recordId, caller, { resolved }));
        if (page) return this.#send(res, 200, await this.#annotations.onPage(page, caller, { resolved }));
        throw new RuntimeError(400, "Ask for a page's notes (?page=) or a record's (?entity=&id=)");
      }
      if (req.method === "POST") return this.#send(res, 201, await this.#annotations.create(await this.#readBody(req, NOTE_BODY_BYTES), caller));
      return this.#notAllowed(res);
    }
    if (part === undefined) {
      if (req.method === "GET") return this.#send(res, 200, await this.#annotations.one(id, caller));
      if (req.method === "PATCH") return this.#send(res, 200, await this.#annotations.update(id, await this.#readBody(req), caller));
      return this.#notAllowed(res);
    }
    if (part === "comments" && n === undefined && req.method === "POST") {
      return this.#send(res, 201, await this.#annotations.reply(id, (await this.#readBody(req)).text, caller));
    }
    if (part === "comments" && n !== undefined) {
      const number = Number(n);
      if (!Number.isInteger(number) || number < 1) return this.#notFound(res);
      if (req.method === "PATCH") return this.#send(res, 200, await this.#annotations.editComment(id, number, (await this.#readBody(req)).text, caller));
      if (req.method === "DELETE") {
        const thread = await this.#annotations.deleteComment(id, number, caller);
        return thread ? this.#send(res, 200, thread) : this.#send(res, 204);
      }
      return this.#notAllowed(res);
    }
    if (part === "agent" && n === undefined && req.method === "POST") {
      if (!this.#settings.agent) throw new RuntimeError(404, "Notes are sent to the AI in development only");
      return this.#send(res, 200, await this.#annotations.sendToAgent(id, caller));
    }
    if (part === "screenshot" && n === undefined && req.method === "GET") {
      const image = await this.#annotations.screenshot(id, caller);
      if (!image) return this.#notFound(res);
      res.writeHead(200, { "Content-Type": image.contentType, "Cache-Control": "private, max-age=3600" });
      res.end(image.bytes);
      return;
    }
    return this.#notFound(res);
  }

  async #messageRoutes(req: IncomingMessage, res: ServerResponse, url: URL, rest: string[], caller: Caller) {
    const [id, extra] = rest;
    if (extra !== undefined) return this.#notFound(res);
    if (id === undefined && req.method === "GET") {
      const box = url.searchParams.get("box") ?? MessageBox.In;
      if (!Object.values(MessageBox).includes(box as never)) throw new RuntimeError(400, `box is ${Object.values(MessageBox).join(" or ")}`);
      return this.#send(res, 200, await this.#messages.box(caller, box as typeof MessageBox[keyof typeof MessageBox]));
    }
    if (id === undefined && req.method === "POST") {
      const body = await this.#readBody(req);
      // A share is a message with its link (the sharing Feature); a message (messaging) may carry one too: the page it is about.
      this.#need(body.link ? [ShareFeature.Messaging, ShareFeature.Sharing] : [ShareFeature.Messaging]);
      return this.#send(res, 201, await this.#messages.send(body, caller));
    }
    if (id !== undefined && req.method === "PATCH") {
      const body = await this.#readBody(req);
      if (body.read !== true) throw new RuntimeError(400, "A message is only marked read: { read: true }");
      return this.#send(res, 200, await this.#messages.markRead(id, caller));
    }
    return this.#notAllowed(res);
  }

  /** Refused (404) unless one of these Features is on here, with logins. */
  #need(any: ShareFeatureId[]) {
    if (any.some((f) => this.#settings.has(f))) return;
    throw new RuntimeError(404, this.#settings.logins ? `This application has no ${any.join(" or ")}` : "Notes, messages and shares need logins (AUTH_MODE=local)");
  }

  #notFound(res: ServerResponse) { this.#send(res, 404, { code: "not-found", message: "Not found" }); }
  #notAllowed(res: ServerResponse) { this.#send(res, 405, { code: "method-not-allowed", message: "Method not allowed" }); }

  static #decode(segment: string): string {
    try { return decodeURIComponent(segment); } catch { throw new RuntimeError(400, "The path is not correctly encoded"); }
  }
}
