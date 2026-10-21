// The assignment approval service's HTTP routes, on the runtime's port (the Application's
// handleRequest): `<BASE_PATH>assignment-requests` (list), `…/options`, POST to submit, and
// `…/<id>/decision`. Until the approvals move onto the runtime, the service keeps its own SQL and
// transactions (assignment-requests.mjs), on PostgreSQL only, and trusts the demo role and person
// the page names (x-role, x-person), as it did on the pages' server.
import type { IncomingMessage, ServerResponse } from "node:http";
// @ts-ignore The approval service is plain JavaScript.
import { assignmentRequests } from "./assignment-requests.mjs";

type Service = {
  options(role: string): Promise<unknown>; list(role: string, actor: string): Promise<unknown>;
  submit(input: object, role: string): Promise<unknown>; decide(id: string, input: object, role: string, actor: string): Promise<unknown>;
};
const MAX_BODY = 16 * 1024;
const refusal = (status: number, message: string) => Object.assign(new Error(message), { status });

export class AssignmentRequestRoutes {
  readonly #base: string;
  readonly #service: Service | null;

  /** `base`: the pages' base path (`/hrproto/`); `pool`: the PostgreSQL pool, none when the records are in JSON. */
  constructor(base: string, pool: unknown | null) {
    this.#base = base;
    this.#service = pool ? assignmentRequests(pool) : null;
  }

  /** Answers the request when it is an approval route. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const pathname = new URL(req.url || "/", "http://localhost").pathname;
    if (!pathname.startsWith(this.#base)) return false;
    const rel = decodeURIComponent(pathname.slice(this.#base.length));
    if (rel !== "assignment-requests" && !rel.startsWith("assignment-requests/")) return false;
    try {
      if (!this.#service) throw refusal(503, "Assignment approvals require the local PostgreSQL store.");
      const role = String(req.headers["x-role"] || ""), actor = String(req.headers["x-person"] || "");
      let result: unknown;
      if (req.method === "GET" && rel === "assignment-requests/options") result = await this.#service.options(role);
      else if (req.method === "GET" && rel === "assignment-requests") result = await this.#service.list(role, actor);
      else if (req.method === "POST") {
        const input = await AssignmentRequestRoutes.#body(req);
        if (rel === "assignment-requests") result = await this.#service.submit(input, role);
        else if (/^assignment-requests\/[0-9a-f-]+\/decision$/i.test(rel)) result = await this.#service.decide(rel.split("/")[1], input, role, actor);
        else throw refusal(404, "Not found.");
      } else throw refusal(405, "Method not allowed.");
      AssignmentRequestRoutes.#send(res, 200, result);
    } catch (error) {
      const status = (error as { status?: number }).status;
      AssignmentRequestRoutes.#send(res, status || 500, { message: status ? (error as Error).message : "The request could not be completed." });
    }
    return true;
  }

  static async #body(req: IncomingMessage): Promise<object> {
    let raw = "";
    for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > MAX_BODY) throw refusal(413, "Request too large."); }
    let input: unknown;
    try { input = JSON.parse(raw); } catch { throw refusal(400, "Invalid JSON."); }
    if (!input || typeof input !== "object" || Array.isArray(input)) throw refusal(400, "Expected an object.");
    return input;
  }

  static #send(res: ServerResponse, status: number, body: unknown) {
    res.writeHead(status, { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff" });
    res.end(JSON.stringify(body));
  }
}
