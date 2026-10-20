// The help's routes on node:http (the MDE runtime; any Node server, and the NestJS module):
//
//   GET /help/route?path=/cases/123   the help of the page a route is
//   GET /help/page/<id>               a page's help, by its id in the page set
//   GET /help/files/<file>            the guide's images (app/docs/)
//
// A page with no help for the caller (no such page, or one they may not open) is 404, which the
// panel shows as nothing. Who is calling is the server's to say (`callerOf`).
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Caller } from "../types.ts";
import type { HelpService } from "../HelpService.ts";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp" };

export type HelpRoutesOptions = {
  /** The guide's folder, whose images it serves. */
  docsDir: string;
  /** Who is calling, from the request; null: no one logged in. */
  callerOf: (req: IncomingMessage) => Caller | Promise<Caller>;
};

export class HelpRoutes {
  readonly #help: HelpService;
  readonly #docsDir: string;
  readonly #callerOf: HelpRoutesOptions["callerOf"];

  constructor(help: HelpService, { docsDir, callerOf }: HelpRoutesOptions) {
    this.#help = help;
    this.#docsDir = path.resolve(docsDir);
    this.#callerOf = callerOf;
  }

  /** Answers the request when it is a help route (true); otherwise leaves it (false). */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url || "/", "http://localhost");
    if (!url.pathname.startsWith("/help/")) return false;
    if (req.method !== "GET" && req.method !== "HEAD") { this.#json(res, 405, { error: "Method not allowed" }); return true; }
    const rest = url.pathname.slice("/help/".length);
    if (rest.startsWith("files/")) { this.#file(res, decodeURIComponent(rest.slice("files/".length))); return true; }
    const caller = await this.#callerOf(req);
    const help = rest === "route" ? this.#help.routeHelp(url.searchParams.get("path") ?? "/", caller)
      : rest.startsWith("page/") ? this.#help.pageHelp(decodeURIComponent(rest.slice("page/".length)), caller)
      : undefined;
    if (help === undefined) { this.#json(res, 404, { error: "Not found" }); return true; }
    if (!help) { this.#json(res, 404, { error: "No help for this page" }); return true; }
    this.#json(res, 200, help);
    return true;
  }

  /** An image of the guide's folder, and nothing outside it. */
  #file(res: ServerResponse, name: string) {
    const file = path.resolve(this.#docsDir, name);
    const type = TYPES[path.extname(file).toLowerCase()];
    if (!type || !file.startsWith(this.#docsDir + path.sep) || !fs.existsSync(file)) { this.#json(res, 404, { error: "Not found" }); return; }
    res.statusCode = 200;
    res.setHeader("content-type", type);
    res.setHeader("cache-control", "no-cache");
    fs.createReadStream(file).pipe(res);
  }

  #json(res: ServerResponse, status: number, body: unknown) {
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body));
  }
}
